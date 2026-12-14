// Shared request helpers: every route reports domain failures with an explicit status.
export const wrap = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res)).catch(next);
export { failure } from "../../packages/storage/index.mjs";
