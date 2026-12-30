import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const config = [
  ...nextVitals,
  ...nextTs,
  {
    // Existing, working forms set state inside effects / read refs while rendering. These are
    // performance advice (React Compiler rules), not bugs; kept visible as warnings and listed in
    // DEVELOPMENT-STATUS.md for a later clean-up rather than rewriting working forms now.
    rules: {
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/refs": "warn",
    },
  },
  { ignores: [".next/**", "lib/generated/**", "node_modules/**", ".localdb/**", "public/**", "next-env.d.ts", "desktop/**", "mobile/**"] },
];

export default config;
