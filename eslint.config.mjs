import next from "eslint-config-next/core-web-vitals";
import typescript from "eslint-config-next/typescript";

const config = [...next, ...typescript, { ignores: [".next/**", "demo/.next/**", "demo/out/**", "demo/next-env.d.ts", "next-env.d.ts"] }];

export default config;
