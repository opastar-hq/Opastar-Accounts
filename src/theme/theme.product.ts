export interface EcosystemProduct {
  id: string;
  name: string;
  domain: string;
  href: string;
  tagline: string;
  status: 'Active' | 'Coming soon';
  category: string;
}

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
  ecosystem: EcosystemProduct[];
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
  ecosystem: [
    {
      id: 'kespend',
      name: 'kespend',
      domain: 'kespend.opastar.com',
      href: 'https://kespend.opastar.com',
      tagline: 'Calm personal finance & expense clarity',
      status: 'Active',
      category: 'Personal Finance',
    },
    {
      id: 'opastar-drive',
      name: 'Opastar Notes',
      domain: 'notes.opastar.com',
      href: 'https://opastar.com/products',
      tagline: 'Quiet, fast workspace for personal writing',
      status: 'Coming soon',
      category: 'Productivity',
    },
  ],
};
