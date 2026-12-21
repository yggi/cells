import { answeredIn } from "../engine/answer.js";
import { resolveSeed } from "./library.js";
export const answered = (text, resolve = resolveSeed) => answeredIn(text, resolve);
