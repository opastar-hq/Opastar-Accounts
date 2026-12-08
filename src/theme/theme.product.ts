export interface ProductTheme {
  brand: {
    name: string;
    domain: string;
    accountsDomain: string;
    tagline: string;
    supportingLine: string;
    logoSrc: string;
    darkFilterId: string;
  };
  tokens: {
    accent: string;
    accentStrong: string;
    lightBackground: string;
    darkBackground: string;
  };
}

export const productTheme: ProductTheme = {
  brand: {
    name: 'Opastar',
    domain: 'opastar.com',
    accountsDomain: 'accounts.opastar.com',
    tagline: 'Technology Company · Thoughtfully engineered. Seamlessly connected.',
    supportingLine: 'Thoughtfully engineered. Seamlessly connected.',
    logoSrc: '/assets/aistudio/Logo_OS_8b323fc7.png',
    darkFilterId: 'opastar-logo-dark',
  },
  tokens: {
    accent: '#1f9bb6',
    accentStrong: '#14788f',
    lightBackground: '#ffffff',
    darkBackground: '#031726',
  },
};
