/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: { sans: ['Manrope', 'ui-sans-serif', 'system-ui', 'sans-serif'] },
      boxShadow: {
        card: '0 1px 2px rgba(30,27,75,0.04), 0 8px 24px -12px rgba(30,27,75,0.12)',
        lift: '0 2px 4px rgba(30,27,75,0.05), 0 20px 40px -16px rgba(67,56,202,0.28)',
      },
    },
  },
  plugins: [],
};
