import { expect } from "chai";
import * as sinon from "sinon";

import { Client } from "../../lib";
import { KontistSDKError } from "../../lib/errors";
import { createClient } from "../helpers";

describe("Auth: DeviceBinding", () => {
  describe("#createDevice", () => {
    const createDeviceParams = {
      name: "iPhone XS",
      key:
        "0402e86575939cd541f016b69b1bc6ee97736f7a6d32c0ad375695ffdc03acf21a3b54224fd164ad6f9cfdfb42b74f49f3d34a41f95d62e893be4977c7ec154f29",
    };

    const createDeviceResponse = {
      deviceId: "daecde61-18a4-4010-a0f7-a8b21c27996a",
      challengeId: "daecde61-18a4-4010-a0f7-a8b21c27996a",
    };

    it("should create device", async () => {
      const client = createClient();
      const requestStub = sinon
        .stub((client.auth.device as any).request, "fetch")
        .resolves(createDeviceResponse);
      const result = await client.auth.device.createDevice(createDeviceParams);

      expect(requestStub.callCount).to.equal(1);
      expect(requestStub.getCall(0).args).to.eql([
        "/api/user/devices",
        "POST",
        createDeviceParams,
      ]);
      expect(result).to.equal(createDeviceResponse);

      requestStub.restore();
    });
  });

  describe("#verifyDevice", () => {
    const deviceId = "daecde61-18a4-4010-a0f7-a8b21c27996a";

    const verifyDeviceParams = {
      challengeId: "daecde61-18a4-4010-a0f7-a8b21c27996a",
      signature: "fake-signature",
    };

    it("should verify device", async () => {
      const client = createClient();
      const requestStub = sinon
        .stub((client.auth.device as any).request, "fetch")
        .resolves();
      const result = await client.auth.device.verifyDevice(
        deviceId,
        verifyDeviceParams,
      );

      expect(requestStub.callCount).to.equal(1);
      expect(requestStub.getCall(0).args).to.eql([
        `/api/user/devices/${deviceId}/verify`,
        "POST",
        verifyDeviceParams,
      ]);
      expect(result).to.equal(undefined);

      requestStub.restore();
    });
  });

  describe("#createDeviceChallenge", () => {
    const deviceId = "daecde61-18a4-4010-a0f7-a8b21c27996a";

    const createDeviceChallengeResponse = {
      id: "83d1a026-dc80-48dc-bc15-4b672716050d",
      stringToSign: "7b6ad39f-1593-4f4d-a84d-b539cc25a3cf",
    };

    it("should create device challenge", async () => {
      const client = createClient();
      const requestStub = sinon
        .stub((client.auth.device as any).request, "fetch")
        .resolves(createDeviceChallengeResponse);
      const result = await client.auth.device.createDeviceChallenge(deviceId);

      expect(requestStub.callCount).to.equal(1);
      expect(requestStub.getCall(0).args).to.eql([
        `/api/user/devices/${deviceId}/challenges`,
        "POST",
      ]);
      expect(result).to.equal(createDeviceChallengeResponse);

      requestStub.restore();
    });
  });

  describe("#verifyDeviceChallenge", () => {
    let requestStub: any;
    let client: Client;

    const deviceId = "daecde61-18a4-4010-a0f7-a8b21c27996a";
    const challengeId = "83d1a026-dc80-48dc-bc15-4b672716050d";

    const verifyDeviceChallengeParams = {
      signature: "fake-signature",
    };

    const verifyDeviceChallengeResponse = {
      token: "fake-confirmed-token",
    };

    beforeEach(() => {
      client = createClient();

      requestStub = sinon
        .stub((client.auth.device as any).request, "fetch")
        .resolves(verifyDeviceChallengeResponse);
    });

    afterEach(() => {
      requestStub.restore();
    });

    it("should verify device challenge", async () => {
      const result = await client.auth.device.verifyDeviceChallenge(
        deviceId,
        challengeId,
        verifyDeviceChallengeParams,
      );

      expect(requestStub.callCount).to.equal(1);
      expect(requestStub.getCall(0).args).to.eql([
        `/api/user/devices/${deviceId}/challenges/${challengeId}/verify`,
        "POST",
        verifyDeviceChallengeParams,
      ]);
      expect(result.accessToken).to.equal(verifyDeviceChallengeResponse.token);
      expect(
        client.auth.tokenManager.token &&
          client.auth.tokenManager.token.accessToken,
      ).to.equal(verifyDeviceChallengeResponse.token);
    });

    describe("when a refresh token is present in the response", () => {
      const verifyDeviceChallengeResponseWithRefreshToken = {
        token: "fake-confirmed-token",
        refresh_token: "fake-confirmed-refresh-token",
      };

      beforeEach(() => {
        requestStub.resolves(verifyDeviceChallengeResponseWithRefreshToken);
      });

      it("should verify device challenge and store the new refresh token", async () => {
        const result = await client.auth.device.verifyDeviceChallenge(
          deviceId,
          challengeId,
          verifyDeviceChallengeParams,
        );

        expect(requestStub.callCount).to.equal(1);
        expect(requestStub.getCall(0).args).to.eql([
          `/api/user/devices/${deviceId}/challenges/${challengeId}/verify`,
          "POST",
          verifyDeviceChallengeParams,
        ]);
        expect(result.accessToken).to.equal(
          verifyDeviceChallengeResponseWithRefreshToken.token,
        );
        expect(result.refreshToken).to.equal(
          verifyDeviceChallengeResponseWithRefreshToken.refresh_token,
        );
        expect(
          client.auth.tokenManager.token &&
            client.auth.tokenManager.token.accessToken,
        ).to.equal(verifyDeviceChallengeResponseWithRefreshToken.token);
        expect(
          client.auth.tokenManager.token &&
            client.auth.tokenManager.token.refreshToken,
        ).to.equal(verifyDeviceChallengeResponseWithRefreshToken.refresh_token);
      });
    });
  });
  describe("path segment encoding", () => {
    it("should keep a crafted deviceId inside the verify path", async () => {
      const client = createClient();
      const requestStub = sinon
        .stub((client.auth.device as any).request, "fetch")
        .resolves();

      await client.auth.device.verifyDevice("../../graphql?", {
        challengeId: "id",
        signature: "sig",
      });

      const path = requestStub.getCall(0).args[0];
      expect(path).to.equal(
        "/api/user/devices/..%2F..%2Fgraphql%3F/verify",
      );
      expect(new URL(path, "http://localhost").pathname).to.equal(path);

      requestStub.restore();
    });

    it("should encode deviceId and challengeId in challenge paths", async () => {
      const client = createClient();
      const requestStub = sinon
        .stub((client.auth.device as any).request, "fetch")
        .resolves({ token: "t" });

      await client.auth.device.createDeviceChallenge("a/b#c");
      await client.auth.device.verifyDeviceChallenge("a/b", "../x?y", {
        signature: "sig",
      });

      expect(requestStub.getCall(0).args[0]).to.equal(
        "/api/user/devices/a%2Fb%23c/challenges",
      );
      expect(requestStub.getCall(1).args[0]).to.equal(
        "/api/user/devices/a%2Fb/challenges/..%2Fx%3Fy/verify",
      );

      requestStub.restore();
    });

    it("should return a rejected promise instead of throwing synchronously", async () => {
      const client = createClient();

      const results = await Promise.all([
        client.auth.device.verifyDevice("..", {
          challengeId: "id",
          signature: "sig",
        }).then(() => null, (e) => e),
        client.auth.device.createDeviceChallenge("..").then(() => null, (e) => e),
        client.auth.device
          .verifyDeviceChallenge("id", "..", { signature: "sig" })
          .then(() => null, (e) => e),
      ]);

      results.forEach((error) =>
        expect(error).to.be.an.instanceOf(KontistSDKError),
      );
    });

    ["", ".", ".."].forEach((deviceId) => {
      it(`should reject deviceId ${JSON.stringify(deviceId)}`, async () => {
        const client = createClient();
        const requestStub = sinon
          .stub((client.auth.device as any).request, "fetch")
          .resolves();

        let error;
        try {
          await client.auth.device.verifyDevice(deviceId, {
            challengeId: "id",
            signature: "sig",
          });
        } catch (e) {
          error = e;
        }

        expect(error).to.be.an.instanceOf(KontistSDKError);
        expect(requestStub.callCount).to.equal(0);

        requestStub.restore();
      });
    });
  });
});
