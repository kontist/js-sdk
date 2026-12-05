import { RenewTokenError } from "../errors";
import { SilentAuthorizationResponse, TimeoutID } from "../types";

export const authorizeSilently = (
  uri: string,
  origin: string,
  timeout: number,
): Promise<SilentAuthorizationResponse> => {
  return new Promise((resolve, reject) => {
    let timeoutId: TimeoutID;
    const iframe = document.createElement("iframe");
    iframe.style.display = "none";
    document.body.appendChild(iframe);

    const cleanup = () => {
      window.removeEventListener("message", onMessageHandler);
      iframe.remove();
      clearTimeout(timeoutId);
    };

    const onMessageHandler = (event: MessageEvent) => {
      if (event.origin !== origin || event.source !== iframe.contentWindow) {
        return;
      }

      cleanup();

      if (event.data?.response) {
        const { code, state } = event.data.response;
        return resolve({ code, state });
      } else {
        const error =
          event.data?.error ??
          new RenewTokenError({
            message: "Invalid message received from server",
          });
        return reject(error);
      }
    };

    window.addEventListener("message", onMessageHandler);
    iframe.src = uri;

    timeoutId = setTimeout(() => {
      cleanup();
      return reject(
        new RenewTokenError({
          message: "Server did not respond with authorization code, aborting.",
        }),
      );
    }, timeout);
  });
};
