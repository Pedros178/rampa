import { customAlphabet } from "nanoid";

/** Identificadores de informe: cortos, sin caracteres confusos (0/O, 1/l). */
export const newId = customAlphabet("abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789", 14);
