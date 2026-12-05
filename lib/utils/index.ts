import { authorizeSilently } from "./authorizeSilently";
import { generateState } from "./generateState";

export * from "./serializeGraphQLError";

export const utils = {
    authorizeSilently,
    generateState,
}
