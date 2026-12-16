import type { Config } from "tailwindcss";

export default {
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        ink: {
          50:  "#f7f7f8",
          100: "#eceef1",
          200: "#d8dde3",
          300: "#b4bcc7",
          500: "#6b7383",
          700: "#363b47",
          900: "#0f1115",
        },
        brand: {
          DEFAULT: "#5b63f3",
          soft: "#eef0ff",
        },
      },
      fontFamily: {
        sans: ["ui-sans-serif", "system-ui", "sans-serif"],
      },
    },
  },
  plugins: [],
} satisfies Config;
