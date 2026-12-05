import * as sinon from "sinon";

import { JSDOM } from "jsdom";
import { RenewTokenError } from "../../lib/errors";
import { authorizeSilently } from "../../lib/utils/authorizeSilently";
import { expect } from "chai";

describe("authorizeSilently", () => {
  let addEventListenerSpy: any;
  let removeEventListenerSpy: any;

  const assertListeners = () => {
    it("should properly setup and teardown message listeners", () => {
      expect(addEventListenerSpy.callCount).to.equal(1);
      expect(addEventListenerSpy.getCall(0).args[0]).to.equal("message");

      expect(removeEventListenerSpy.callCount).to.equal(1);
      expect(removeEventListenerSpy.getCall(0).args[0]).to.equal("message");
    });
  };

  const postFromIframe = (data: any, source?: any) => {
    const iframe = document.querySelector("iframe") as HTMLIFrameElement;
    window.dispatchEvent(
      new (window as any).MessageEvent("message", {
        data,
        origin: "",
        source: source === undefined ? iframe.contentWindow : source,
      }),
    );
  };

  before(() => {
    const jsdom = new JSDOM("<html><body></body></html>");
    (global as any).window = jsdom.window;
    (global as any).document = window.document;
    addEventListenerSpy = sinon.spy(window, "addEventListener");
    removeEventListenerSpy = sinon.spy(window, "removeEventListener");
  });

  describe("when receiving a message with an authorization code in the response", () => {
    let result: any;
    const code = "some-random-code";
    const state = "some-state";

    before(async () => {
      addEventListenerSpy.resetHistory();
      removeEventListenerSpy.resetHistory();

      setTimeout(() => {
        postFromIframe({ response: { code, state } });
      }, 100);

      result = await authorizeSilently("http://some.url", "", 10000);
    });

    it("should return the authorization code and state", () => {
      expect(result).to.deep.equal({ code, state });
    });

    assertListeners();
  });

  describe("when receiving an error", () => {
    let error: any;
    const expectedError = "some-error";

    before(async () => {
      addEventListenerSpy.resetHistory();
      removeEventListenerSpy.resetHistory();

      setTimeout(() => {
        postFromIframe({ error: expectedError });
      }, 100);

      try {
        await authorizeSilently("http://some.url", "", 10000);
      } catch (err) {
        error = err;
      }
    });

    it("should reject with the returned error", () => {
      expect(error).to.equal(expectedError);
    });

    assertListeners();
  });

  describe("when receiving an invalid message", () => {
    let error: any;

    before(async () => {
      addEventListenerSpy.resetHistory();
      removeEventListenerSpy.resetHistory();

      setTimeout(() => {
        postFromIframe({ invalid: "response" });
      }, 100);

      try {
        await authorizeSilently("http://some.url", "", 10000);
      } catch (err) {
        error = err;
      }
    });

    it("should throw a RenewTokenError", () => {
      expect(error).to.be.an.instanceof(RenewTokenError);
      expect(error.message).to.equal("Invalid message received from server");
    });

    assertListeners();
  });

  describe("when receiving an empty message", () => {
    let error: any;

    before(async () => {
      addEventListenerSpy.resetHistory();
      removeEventListenerSpy.resetHistory();

      setTimeout(() => {
        postFromIframe(null);
      }, 100);

      try {
        await authorizeSilently("http://some.url", "", 10000);
      } catch (err) {
        error = err;
      }
    });

    it("should throw a RenewTokenError", () => {
      expect(error).to.be.an.instanceof(RenewTokenError);
      expect(error.message).to.equal("Invalid message received from server");
    });

    assertListeners();
  });

  describe("when the message origin is not the expected one", () => {
    let error: any;

    before(async () => {
      addEventListenerSpy.resetHistory();
      removeEventListenerSpy.resetHistory();

      setTimeout(() => {
        postFromIframe({ response: { code: "some-random-code" } });
      }, 100);

      try {
        await authorizeSilently(
          "http://some.url",
          "http://some.wrong.origin",
          200,
        );
      } catch (err) {
        error = err;
      }
    });

    it("should throw a RenewTokenError", () => {
      expect(error).to.be.an.instanceof(RenewTokenError);
      expect(error.message).to.equal(
        "Server did not respond with authorization code, aborting.",
      );
    });

    assertListeners();
  });

  describe("when the message does not come from the authorization iframe", () => {
    let result: any;
    const code = "some-random-code";

    before(async () => {
      addEventListenerSpy.resetHistory();
      removeEventListenerSpy.resetHistory();

      setTimeout(() => {
        postFromIframe({ response: { code: "attacker-code", state: "x" } }, window);
        postFromIframe({ response: { code: "attacker-code", state: "x" } }, null);
      }, 50);
      setTimeout(() => {
        postFromIframe({ response: { code, state: "some-state" } });
      }, 150);

      result = await authorizeSilently("http://some.url", "", 10000);
    });

    it("should ignore it and keep waiting for the iframe response", () => {
      expect(result).to.deep.equal({ code, state: "some-state" });
    });

    assertListeners();
  });

  after(() => {
    (global as any).window = undefined;
    (global as any).document = undefined;
    addEventListenerSpy.restore();
    removeEventListenerSpy.restore();
  });
});
