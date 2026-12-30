// SPDX-License-Identifier: Apache-2.0
// node:url for the page: a module's address as a path in the page's memory (fs.mjs), such as /portable/council.mjs.
export const fileURLToPath = (u) => decodeURIComponent(new URL(String(u)).pathname);
