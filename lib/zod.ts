import { z } from "zod";

// zod speeds itself up by generating code, and tries eval() to see whether it may. The content security policy refuses
// both (lib/security-headers.ts). Set before any schema is built, so import `z` from here, never from "zod".
z.config({ jitless: true });

export { z };
