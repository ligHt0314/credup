/** @type {import('tailwindcss').Config} */
const config = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        navy: {
          50: "#f1f5f9",
          100: "#e2e8f0",
          600: "#26466d",
          700: "#1b3658",
          800: "#122640",
          900: "#0c1b30",
          950: "#071120",
        },
        tealbrand: {
          50: "#edfcf9",
          100: "#d0f7ef",
          200: "#a2ede0",
          500: "#14b8a6",
          600: "#0d9488",
          700: "#0f766e",
          800: "#115e59",
          900: "#134e4a",
        },
      },
      fontFamily: {
        sans: [
          "Plus Jakarta Sans",
          "Inter",
          "ui-sans-serif",
          "system-ui",
          "-apple-system",
          "BlinkMacSystemFont",
          "Segoe UI",
          "sans-serif",
        ],
      },
      boxShadow: {
        card: "0 1px 2px 0 rgba(12, 27, 48, 0.04), 0 4px 14px -4px rgba(12, 27, 48, 0.06)",
        "card-hover": "0 4px 12px -2px rgba(12, 27, 48, 0.08), 0 12px 24px -8px rgba(12, 27, 48, 0.08)",
        "glow-teal": "0 8px 24px -6px rgba(13, 148, 136, 0.35)",
      },
    },
  },
  plugins: [],
};

export default config;
