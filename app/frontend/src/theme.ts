// Fluent UI 2 themes with Fabric green (#117865 at step 80) as the brand colour.
import { createDarkTheme, createLightTheme, type BrandVariants, type Theme } from '@fluentui/react-components';

const fabricGreen: BrandVariants = {
  10: '#020606', 20: '#0C1E1B', 30: '#0E322D', 40: '#0D403A', 50: '#0B4F47', 60: '#095E54', 70: '#0B6D61', 80: '#117865',
  90: '#2E8676', 100: '#469484', 110: '#5CA293', 120: '#72B0A2', 130: '#88BEB1', 140: '#9ECCC1', 150: '#B5DAD1', 160: '#CCE8E1',
};

export const lightTheme: Theme = createLightTheme(fabricGreen);

// In dark mode the brand foreground needs a lighter step to stay readable (Fluent theme designer guidance).
export const darkTheme: Theme = {
  ...createDarkTheme(fabricGreen),
  colorBrandForeground1: fabricGreen[110],
  colorBrandForeground2: fabricGreen[120],
};
