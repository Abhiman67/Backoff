import next from "eslint-config-next";
import { globalIgnores } from "eslint/config";

const config = [...next, globalIgnores(["release/**"])];
export default config;
