import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist"] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    plugins: {
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "react-refresh/only-export-components": ["warn", { allowConstantExport: true }],
      "@typescript-eslint/no-unused-vars": "off",
    },
  },
  // Código copiado do gerador (modelos e telas): exporta componentes e constantes juntos, como no original. Só esta regra
  // fica desligada; o resto vale (MUDANÇA NO REGRA+, Task 9).
  {
    files: ["src/cardapios/modelos/**/*.{ts,tsx}", "src/cardapios/telas/*/**/*.{ts,tsx}", "src/cardapios/componentes/**/*.{ts,tsx}"],
    // Os arquivos do Regra+ (telas/LayoutDosCardapios.tsx, telas/em-andamento.tsx, acoes-da-moldura.tsx) seguem com a regra
    ignores: ["src/cardapios/componentes/acoes-da-moldura.tsx"],
    rules: { "react-refresh/only-export-components": "off" },
  },
);
