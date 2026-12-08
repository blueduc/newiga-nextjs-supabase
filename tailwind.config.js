/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: ["./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    container: { center: true },
    extend: {
      colors: {
        mint: "#18A985",
        mist: "#EAF8F4",
        paper: "#F7FBFA",
      },
      boxShadow: {
        soft: "0 24px 80px rgba(15, 118, 110, 0.08)",
      },
    },
  },
  plugins: [],
};
