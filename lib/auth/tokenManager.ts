import * as ClientOAuth2 from "client-oauth2";

import {
  AuthorizationRequest,
  FetchTokenOpts,
  GetAuthUriOpts,
  TokenManagerOpts,
} from "../types";
import {
  KontistSDKError,
  RenewTokenError,
  UserUnauthorizedError,
} from "../errors";

import { btoa } from "abab";
import { sha256 } from "js-sha256";
import { utils } from "../utils";

const DEFAULT_TOKEN_REFRESH_TIMEOUT = 10000;

const getQueryParam = (uri: string, name: string): string | null => {
  const queryStart = uri.indexOf("?");
  if (queryStart === -1) {
    return null;
  }
  const query = uri.slice(queryStart + 1).split("#")[0];
  return new URLSearchParams(query).get(name);
};

export class TokenManager {

  /**
   * Returns current token used for API requests.
   *
   * @returns  token object which might contain token(s), scope(s), token type and expiration time
   */
  get token(): ClientOAuth2.Token | null {
    return this._token;
  }
  private oauth2Client: ClientOAuth2;
  private _token: ClientOAuth2.Token | null = null;
  private baseUrl: string;
  private state?: string;
  private verifier?: string;

  /**
   * @param baseUrl  Kontist API base url
   * @param opts     oauth2Client and optional state and verifier
   */
  constructor(baseUrl: string, opts: TokenManagerOpts) {
    const { verifier, state, oauth2Client } = opts;
    this.baseUrl = baseUrl;
    this.oauth2Client = oauth2Client;
    this.verifier = verifier;
    this.state = state;
  }

  /**
   * Build a uri to which the user must be redirected for login.
   * Use `createAuthorizationRequest` to also get the `state` that must be
   * verified on callback.
   */
  public getAuthUri = async (opts: GetAuthUriOpts = {}): Promise<string> => {
    const { uri } = await this.createAuthorizationRequest(opts);
    return uri;
  }

  /**
   * Build a login uri together with the `state` bound to it.
   * The returned `state` must be stored in the user's session and passed to
   * `fetchToken` on callback.
   *
   * @param opts  optional query parameters and `state`; unless given (or set
   *              together with `verifier` on the client), a cryptographically
   *              random `state` is generated for every call
   */
  public createAuthorizationRequest = async (
    opts: GetAuthUriOpts = {},
  ): Promise<AuthorizationRequest> => {
    const query: {
      [key: string]: string | string[];
    } = {
      ...(opts.query || {}),
    };
    const queryState = typeof query.state === "string" ? query.state : undefined;
    delete query.state;

    const state =
      opts.state ||
      queryState ||
      (this.verifier ? this.state : undefined) ||
      utils.generateState();

    if (this.verifier) {
      // Implemented according to https://tools.ietf.org/html/rfc7636#appendix-A
      const challenge =
        btoa(String.fromCharCode.apply(null, sha256.array(this.verifier)))!

        .split("=")[0]
        .replace(/\+/g, "-")
        .replace(/\//g, "_");

      query.code_challenge = challenge;
      query.code_challenge_method = "S256";
    }

    const uri = this.oauth2Client.code.getUri({ query, state });

    return { uri, state };
  }

  /**
   * This method must be called during the callback via `redirectUri`.
   *
   * @param callbackUri  `redirectUri` containing OAuth2 data after user authentication
   * @param opts         `state` returned by `createAuthorizationRequest` for this user.
   *                     Required unless the client was created with `verifier` and `state`.
   * @returns            token object which might contain token(s), scope(s), token type and expiration time
   * @throws             when no expected `state` is available or it does not match the callback
   */
  public fetchToken = async (
    callbackUri: string,
    opts: FetchTokenOpts = {},
  ): Promise<ClientOAuth2.Token> => {
    const expectedState = opts.state || (this.verifier ? this.state : undefined);

    if (!expectedState) {
      throw new KontistSDKError({
        message:
          "Missing 'state': pass the state returned by 'createAuthorizationRequest' to 'fetchToken'.",
      });
    }

    const callbackState = getQueryParam(callbackUri, "state");
    if (callbackState !== expectedState) {
      throw new KontistSDKError({
        message: "Invalid 'state' in callback uri.",
      });
    }

    const options: {
      state: string;
      body?: {
        code_verifier: string;
      };
    } = { state: expectedState };

    if (this.verifier) {
      options.body = {
        code_verifier: this.verifier,
      };
    }

    const token = await this.oauth2Client.code.getToken(callbackUri, options);

    this._token = token;

    return token;
  }

  /**
   * Fetches token from owner credentials.
   * Only works for client IDs that support the 'password' grant type
   *
   * @param options     Username, password, and an optional set of scopes
   *                    When given a set of scopes, they override the default list of
   *                    scopes of `this` instance
   *
   * @returns           token object which might contain token(s), scope(s), token type and expiration time
   */
  public fetchTokenFromCredentials = async (options: {
    username: string;
    password: string;
    scopes?: string[];
  }) => {
    const getTokenOpts = options.scopes ? { scopes: options.scopes } : {};
    const token = await this.oauth2Client.owner.getToken(
      options.username,
      options.password,
      getTokenOpts,
    );

    this._token = token;

    return token;
  }

  /**
   * Refresh auth token silently for browser environments
   * Renew auth token
   *
   * @param timeout  optional timeout for renewal in ms
   */
  public refresh = async (
    timeout: number = DEFAULT_TOKEN_REFRESH_TIMEOUT,
  ): Promise<ClientOAuth2.Token> =>
    this.verifier
      ? this.renewWithWebMessage(timeout)
      : this.renewWithRefreshToken(timeout)

  /**
   * Sets up  previously created token for all upcoming requests.
   *
   * @param accessToken   access token
   * @param refreshToken  optional refresh token
   * @param tokenType     token type
   * @returns             token object which might contain token(s), scope(s), token type and expiration time
   */
  public setToken = (
    accessToken: string,
    refreshToken?: string,
    tokenType?: string,
  ): ClientOAuth2.Token => {
    const data = {};
    let token;

    if (tokenType && refreshToken) {
      token = this.oauth2Client.createToken(
        accessToken,
        refreshToken,
        tokenType,
        data,
      );
    } else if (refreshToken) {
      token = this.oauth2Client.createToken(accessToken, refreshToken, data);
    } else {
      token = this.oauth2Client.createToken(accessToken, data);
    }

    this._token = token;

    return token;
  }

  /**
   * Renew auth token using refresh token
   *
   * @param timeout  timeout for renewal in ms
   */
  private renewWithRefreshToken = async (
    timeout: number,
  ): Promise<ClientOAuth2.Token> => {
    return new Promise(async (resolve, reject) => {
      if (!this.token) {
        throw new UserUnauthorizedError();
      }

      const timeoutId = setTimeout(() => {
        reject(
          new RenewTokenError({
            message: "Server did not respond with a new auth token, aborting.",
          }),
        );
      }, timeout);

      let token;
      try {
        token = await this.token.refresh();
      } catch (error) {
        return reject(
          new RenewTokenError({
            message: (error as Error).message,
          }),
        );
      }

      clearTimeout(timeoutId);

      this._token = token;
      return resolve(token);
    });
  }

  /**
   * Renew auth token for browser environments using web_message response mode and prompt none
   *
   * @param timeout  timeout for renewal in ms
   */
  private renewWithWebMessage = async (
    timeout: number,
  ): Promise<ClientOAuth2.Token> => {
    if (!document || !window) {
      throw new RenewTokenError({
        message:
          "Web message token renewal is only available in browser environments",
      });
    }

    const { uri: iframeUri, state } = await this.createAuthorizationRequest({
      query: {
        prompt: "none",
        response_mode: "web_message",
      },
      state: utils.generateState(),
    });

    try {
      const response = await utils.authorizeSilently(
        iframeUri,
        this.baseUrl,
        timeout,
      );
      if (!response.code || response.state !== state) {
        throw new RenewTokenError({
          message: "Invalid state received from server",
        });
      }
      const fetchTokenUri = `${
        document.location.origin
      }?code=${encodeURIComponent(response.code)}&state=${encodeURIComponent(
        state,
      )}`;
      const token = await this.fetchToken(fetchTokenUri, { state });

      return token;
    } catch (error) {
      throw new RenewTokenError({
        message: (error as Error).message,
      });
    }
  }
}
