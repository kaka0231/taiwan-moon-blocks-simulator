/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        temple: {
          red: "#9E1B1B",
          crimson: "#7A1212",
          gold: "#D4AF37",
          amber: "#F59E0B",
          paper: "#FDF6E3",
          ink: "#2C1810",
        },
      },
      keyframes: {
        tossLeft: {
          "0%": { transform: "translateY(0) rotate(0deg) scale(1)" },
          "30%": { transform: "translateY(-85px) rotate(-190deg) scale(1.12)" },
          "65%": { transform: "translateY(8px) rotate(-350deg) scale(0.96)" },
          "82%": { transform: "translateY(-14px) rotate(-365deg) scale(1.02)" },
          "100%": { transform: "translateY(0) rotate(-360deg) scale(1)" },
        },
        tossRight: {
          "0%": { transform: "translateY(0) rotate(0deg) scale(1)" },
          "35%": { transform: "translateY(-95px) rotate(210deg) scale(1.14)" },
          "68%": { transform: "translateY(10px) rotate(355deg) scale(0.95)" },
          "85%": { transform: "translateY(-12px) rotate(368deg) scale(1.02)" },
          "100%": { transform: "translateY(0) rotate(360deg) scale(1)" },
        },
      },
      animation: {
        "toss-left": "tossLeft 0.72s cubic-bezier(0.22, 1, 0.36, 1)",
        "toss-right": "tossRight 0.76s cubic-bezier(0.22, 1, 0.36, 1)",
      },
    },
  },
  plugins: [],
};
