import { rewriteAll, ROUNDS } from "../rewrite.js";
import { readHeads } from "./readhead.js";
export const migrations = (_options = {}) => (source, result) => [...readHeads(source, result)];
export const migrate = (source, options = {}) => rewriteAll(source, migrations(options), ROUNDS, options);
