export interface PolicyMetadata {
  id: 'terms' | 'privacy' | 'acceptable-use';
  policyName: string;
  version: string;
  stage: 'Private Beta';
  effectiveDate: string;
  lastUpdated: string;
  path: '/terms' | '/privacy' | '/acceptable-use';
  intro: string;
}

export type PolicyBlock =
  | { type: 'paragraph'; text: string }
  | { type: 'list'; items: string[] }
  | { type: 'details'; rows: { label: string; value: string }[] }
  | { type: 'note'; text: string };

export interface PolicySection {
  id: string;
  heading: string;
  blocks: PolicyBlock[];
}

export interface LegalDocument {
  meta: PolicyMetadata;
  sections: PolicySection[];
  closingNote?: {
    message: string;
    tagline?: string;
  };
}

export const TERMS_DOCUMENT: LegalDocument = {
  meta: {
    id: 'terms',
    policyName: 'Terms and Conditions',
    version: '1.0',
    stage: 'Private Beta',
    effectiveDate: 'July 30, 2026',
    lastUpdated: 'July 30, 2026',
    path: '/terms',
    intro:
      'These Terms and Conditions govern your access to and use of Opastar websites, accounts, and connected services during our initial Private Beta phase.',
  },
  sections: [
    {
      id: 'section-1',
      heading: '1. Introduction',
      blocks: [
        { type: 'paragraph', text: 'Welcome to Opastar.' },
        {
          type: 'paragraph',
          text: 'Opastar is a technology platform being developed to provide connected digital products and services through a unified ecosystem.',
        },
        {
          type: 'paragraph',
          text: 'These Terms and Conditions ("Terms") govern your access to and use of Opastar websites, platforms, applications, accounts, and related services, including:',
        },
        {
          type: 'list',
          items: [
            'Opastar Website ("opastar.com")',
            'Opastar Accounts ("accounts.opastar.com")',
            'Other products and services that may be introduced under the Opastar brand.',
          ],
        },
        {
          type: 'paragraph',
          text: 'By accessing or using Opastar, you agree to these Terms. If you do not agree, you must not use the services.',
        },
      ],
    },
    {
      id: 'section-2',
      heading: '2. About Opastar',
      blocks: [
        {
          type: 'paragraph',
          text: 'Opastar is currently operating in a limited Private Beta phase.',
        },
        { type: 'paragraph', text: 'During this phase:' },
        {
          type: 'list',
          items: [
            'Access may be limited to invited users.',
            'Certain features may be incomplete or experimental.',
            'Services may change as development progresses.',
            'Some features may be unavailable or temporarily disabled.',
          ],
        },
        {
          type: 'paragraph',
          text: 'Opastar may introduce additional products, features, and services in the future.',
        },
      ],
    },
    {
      id: 'section-3',
      heading: '3. Eligibility',
      blocks: [
        { type: 'paragraph', text: 'To use Opastar, you must:' },
        {
          type: 'list',
          items: [
            'Be legally capable of entering into a binding agreement.',
            'Provide accurate and truthful registration information.',
            'Use the services in compliance with applicable laws.',
            'Meet any minimum age requirements imposed by applicable law.',
          ],
        },
        {
          type: 'paragraph',
          text: 'If you are not legally permitted to use the services, you must not create an account.',
        },
      ],
    },
    {
      id: 'section-4',
      heading: '4. Opastar Account',
      blocks: [
        {
          type: 'paragraph',
          text: 'An Opastar Account may provide access to multiple products and services within the Opastar ecosystem.',
        },
        { type: 'paragraph', text: 'You agree to:' },
        {
          type: 'list',
          items: [
            'Provide accurate registration information.',
            'Keep your account information up to date.',
            'Maintain the confidentiality of your password and authentication credentials.',
            'Protect your account from unauthorized access.',
            'Notify Opastar promptly if you suspect unauthorized account activity.',
          ],
        },
        {
          type: 'paragraph',
          text: "You are responsible for activities conducted through your account, except where applicable law provides otherwise or the activity results from Opastar's own failure to meet its obligations.",
        },
        {
          type: 'paragraph',
          text: 'Opastar may introduce additional account security features in the future.',
        },
      ],
    },
    {
      id: 'section-5',
      heading: '5. Account Registration and Username',
      blocks: [
        {
          type: 'paragraph',
          text: 'Each user may be required to create a unique username.',
        },
        { type: 'paragraph', text: 'You must not:' },
        {
          type: 'list',
          items: [
            'Impersonate another person or organization.',
            'Use a username intended to deceive or mislead others.',
            'Register usernames that violate applicable laws or third-party rights.',
            'Use abusive, hateful, fraudulent, or otherwise inappropriate usernames.',
          ],
        },
        {
          type: 'paragraph',
          text: 'Opastar reserves the right to restrict or reclaim usernames in cases involving impersonation, abuse, security concerns, legal requirements, or violations of these Terms.',
        },
      ],
    },
    {
      id: 'section-6',
      heading: '6. Acceptable Use',
      blocks: [
        { type: 'paragraph', text: 'You agree not to use Opastar to:' },
        {
          type: 'list',
          items: [
            'Violate any applicable law or regulation.',
            'Engage in fraud, scams, identity theft, or impersonation.',
            'Distribute malware, viruses, or harmful software.',
            'Attempt unauthorized access to accounts, systems, or infrastructure.',
            'Interfere with the security, availability, or performance of Opastar.',
            'Abuse, harass, threaten, or harm other users.',
            'Infringe intellectual property, privacy, or other legal rights.',
            'Distribute unlawful, deceptive, or malicious content.',
            'Exploit bugs or vulnerabilities for unauthorized purposes.',
          ],
        },
        {
          type: 'paragraph',
          text: 'You must not reverse engineer, disrupt, overload, or attempt to bypass security controls except where applicable law expressly permits such activity.',
        },
      ],
    },
    {
      id: 'section-7',
      heading: '7. Private Beta and Free Access',
      blocks: [
        {
          type: 'paragraph',
          text: 'During the initial Private Beta phase, Opastar may provide selected users with free access to certain services.',
        },
        { type: 'paragraph', text: 'Unless expressly stated otherwise:' },
        {
          type: 'list',
          items: [
            'No subscription fee is required for Private Beta access.',
            'Access is provided for testing and evaluation.',
            'Features may be added, modified, restricted, or removed.',
            'Access may be limited, suspended, or discontinued.',
            'Beta access does not guarantee permanent access or future availability.',
          ],
        },
        {
          type: 'paragraph',
          text: 'Opastar will clearly communicate any future introduction of paid services and applicable pricing before charging users.',
        },
      ],
    },
    {
      id: 'section-8',
      heading: '8. Privacy and Personal Information',
      blocks: [
        { type: 'paragraph', text: 'Your privacy is important to Opastar.' },
        {
          type: 'paragraph',
          text: 'Our collection, use, storage, and processing of personal information are described in our Privacy Policy.',
        },
        {
          type: 'paragraph',
          text: 'By using Opastar, you acknowledge that you have had the opportunity to review the Privacy Policy.',
        },
        {
          type: 'paragraph',
          text: 'Opastar will handle personal information in accordance with its Privacy Policy and applicable data protection laws.',
        },
      ],
    },
    {
      id: 'section-9',
      heading: '9. Intellectual Property',
      blocks: [
        {
          type: 'paragraph',
          text: "Unless otherwise stated, Opastar's name, logos, branding, website design, software, interfaces, documentation, and other original materials are owned by or licensed to Opastar.",
        },
        {
          type: 'paragraph',
          text: 'You may not copy, reproduce, distribute, modify, commercially exploit, or create derivative works from Opastar materials without prior authorization, except where permitted by applicable law.',
        },
        {
          type: 'paragraph',
          text: 'You retain ownership of content and materials that you lawfully own and submit to Opastar.',
        },
        {
          type: 'paragraph',
          text: 'You grant Opastar only the limited rights reasonably necessary to operate, maintain, secure, and provide the services, subject to our Privacy Policy and applicable law.',
        },
      ],
    },
    {
      id: 'section-10',
      heading: '10. Third-Party Services',
      blocks: [
        {
          type: 'paragraph',
          text: 'Opastar may integrate with or provide links to third-party websites, applications, platforms, or services.',
        },
        {
          type: 'paragraph',
          text: 'Third-party services are governed by their own terms and privacy policies.',
        },
        {
          type: 'paragraph',
          text: 'Opastar does not control third-party services and is not responsible for their content, availability, or practices, except where applicable law provides otherwise.',
        },
      ],
    },
    {
      id: 'section-11',
      heading: '11. Service Availability and Changes',
      blocks: [
        {
          type: 'paragraph',
          text: 'Opastar aims to provide reliable services but does not guarantee uninterrupted or error-free operation.',
        },
        { type: 'paragraph', text: 'Services may occasionally be unavailable due to:' },
        {
          type: 'list',
          items: [
            'Maintenance or upgrades.',
            'Security incidents.',
            'Technical failures.',
            'Third-party service disruptions.',
            'Events beyond our reasonable control.',
          ],
        },
        {
          type: 'paragraph',
          text: 'Opastar may update, modify, suspend, or discontinue features when reasonably necessary, subject to applicable legal obligations.',
        },
      ],
    },
    {
      id: 'section-12',
      heading: '12. Account Suspension and Termination',
      blocks: [
        {
          type: 'paragraph',
          text: 'Opastar may restrict, suspend, or terminate an account where reasonably necessary because of:',
        },
        {
          type: 'list',
          items: [
            'Violations of these Terms.',
            'Fraudulent or abusive activity.',
            'Security threats or unauthorized access.',
            'Legal or regulatory requirements.',
            'Conduct that creates significant risk to Opastar or its users.',
          ],
        },
        {
          type: 'paragraph',
          text: 'Where appropriate and legally permitted, Opastar will provide notice and an opportunity to address the issue.',
        },
        {
          type: 'paragraph',
          text: 'You may stop using Opastar and request account deletion through the available account settings or support channels.',
        },
        {
          type: 'paragraph',
          text: 'Account deletion and data retention will be handled in accordance with the Privacy Policy and applicable law.',
        },
      ],
    },
    {
      id: 'section-13',
      heading: '13. Disclaimers',
      blocks: [
        {
          type: 'paragraph',
          text: 'To the extent permitted by applicable law, Private Beta services are provided on an experimental and development basis.',
        },
        { type: 'paragraph', text: 'Opastar does not guarantee that:' },
        {
          type: 'list',
          items: [
            'Every feature will function without errors.',
            'Services will always be available.',
            'All defects will be corrected immediately.',
            'Beta features will remain available in future releases.',
          ],
        },
        {
          type: 'paragraph',
          text: 'Nothing in these Terms excludes guarantees, rights, or protections that cannot legally be excluded under applicable law.',
        },
      ],
    },
    {
      id: 'section-14',
      heading: '14. Limitation of Liability',
      blocks: [
        {
          type: 'paragraph',
          text: 'To the extent permitted by applicable law, Opastar will not be liable for indirect, incidental, special, or consequential losses arising from the use of or inability to use its services.',
        },
        {
          type: 'paragraph',
          text: 'Nothing in these Terms limits or excludes liability where such limitation or exclusion is prohibited by law, including liability for fraud, intentional misconduct, or other non-excludable legal responsibilities.',
        },
        {
          type: 'paragraph',
          text: 'Any limitation of liability must be interpreted consistently with applicable consumer protection and other mandatory laws.',
        },
      ],
    },
    {
      id: 'section-15',
      heading: '15. Changes to These Terms',
      blocks: [
        {
          type: 'paragraph',
          text: 'Opastar may update these Terms as its products, services, and legal requirements evolve.',
        },
        {
          type: 'paragraph',
          text: 'When significant changes are made, Opastar will take reasonable steps to notify users through the website, account interface, or other appropriate communication channels.',
        },
        {
          type: 'paragraph',
          text: 'The updated version will display a revised "Last Updated" date.',
        },
        {
          type: 'paragraph',
          text: 'Where required by law, Opastar will obtain renewed acceptance before applying material changes.',
        },
      ],
    },
    {
      id: 'section-16',
      heading: '16. Governing Law and Disputes',
      blocks: [
        {
          type: 'paragraph',
          text: "These Terms will be governed by the laws applicable to the legal entity operating Opastar, subject to mandatory consumer protection and other applicable laws in the user's jurisdiction.",
        },
        {
          type: 'paragraph',
          text: 'Opastar aims to resolve disputes through good-faith communication.',
        },
        {
          type: 'paragraph',
          text: 'If a dispute cannot be resolved informally, it may be referred to the competent courts or dispute resolution mechanisms permitted by applicable law.',
        },
        {
          type: 'paragraph',
          text: 'Nothing in this section removes any mandatory rights available to consumers.',
        },
      ],
    },
    {
      id: 'section-17',
      heading: '17. Contact Information',
      blocks: [
        {
          type: 'paragraph',
          text: 'For questions, complaints, or support regarding these Terms, please contact:',
        },
        {
          type: 'details',
          rows: [
            { label: 'Brand', value: 'Opastar' },
            { label: 'Website', value: 'https://opastar.com' },
            { label: 'Account Portal', value: 'https://accounts.opastar.com' },
            { label: 'Contact Email', value: 'opastarhq@opastar.com' },
          ],
        },
        {
          type: 'note',
          text: "Until Opastar's legal entity details are finalized, do not treat the Opastar brand name alone as the name of a registered company.",
        },
      ],
    },
    {
      id: 'section-18',
      heading: '18. Final Agreement',
      blocks: [
        {
          type: 'paragraph',
          text: 'These Terms, together with the applicable Privacy Policy and other policies referenced herein, govern your use of Opastar.',
        },
        {
          type: 'paragraph',
          text: 'If any provision is found to be unenforceable, the remaining provisions will continue to apply to the extent permitted by law.',
        },
      ],
    },
  ],
  closingNote: {
    message: 'Thank you for being part of Opastar.',
    tagline: 'Opastar — Thoughtfully engineered. Seamlessly connected.',
  },
};

export const PRIVACY_DOCUMENT: LegalDocument = {
  meta: {
    id: 'privacy',
    policyName: 'Privacy Policy',
    version: '1.0',
    stage: 'Private Beta',
    effectiveDate: 'July 30, 2026',
    lastUpdated: 'July 30, 2026',
    path: '/privacy',
    intro:
      'This Privacy Policy explains clearly and transparently what information Opastar handles today, how the current Private Beta frontend behaves, and how personal information will be handled when live account services are connected.',
  },
  sections: [
    {
      id: 'privacy-overview',
      heading: '1. Overview and Entity Information',
      blocks: [
        {
          type: 'paragraph',
          text: 'Opastar is currently in a Private Beta development phase. This Privacy Policy describes how personal information is handled across Opastar websites and account interfaces, including opastar.com and accounts.opastar.com.',
        },
        {
          type: 'details',
          rows: [
            { label: 'Brand', value: 'Opastar' },
            { label: 'Operating Legal Entity', value: '[Insert Legal Entity Name]' },
            { label: 'Registered Address', value: '[Insert Registered Business Address]' },
            { label: 'Privacy / Data Protection Contact', value: 'opastarhq@opastar.com' },
          ],
        },
        {
          type: 'note',
          text: 'Placeholder fields above indicate legal entity details that have not yet been finalized. Until Opastar’s legal entity records are finalized, do not treat the Opastar brand name alone as a registered corporate entity.',
        },
      ],
    },
    {
      id: 'privacy-collected',
      heading: '2. Personal Information and Current Phase Status',
      blocks: [
        {
          type: 'paragraph',
          text: 'In the current frontend development phase of Opastar Accounts, backend databases, email delivery, and live authentication servers are not yet connected. As a result, entries typed into sign-in, registration, or recovery forms remain strictly in temporary browser memory for local validation and are not submitted to, stored by, or retained on an Opastar server.',
        },
        {
          type: 'paragraph',
          text: 'Once live account services are activated in a future release, Opastar is designed to handle only the categories of information you provide or that are needed to operate your account:',
        },
        {
          type: 'list',
          items: [
            'Account Registration and Profile Information: First name, optional last name, date of birth (used to verify age eligibility), gender selection (and optional custom gender text if selected), and your chosen @opastar.com username.',
            'Recovery Contact Information: Your recovery email address, provided for account recovery and essential security notices.',
            'Authentication and Account Security Information: Passwords (which are not logged, stored in persistent browser storage, or exposed in URLs) and future security credentials such as passkeys or multi-factor verification settings when enabled.',
          ],
        },
      ],
    },
    {
      id: 'privacy-technical-logs',
      heading: '3. Device, Browser, IP Address, and Technical Information',
      blocks: [
        {
          type: 'paragraph',
          text: 'The current client-side application does not collect IP addresses, browser fingerprints, advertising identifiers, or behavioral analytics.',
        },
        {
          type: 'paragraph',
          text: 'When Opastar’s live hosting and backend infrastructure are connected in future phases, standard technical log information—such as IP address, browser user-agent, request timestamps, and security event records—may be processed as required to deliver the service, prevent abuse, and protect accounts against unauthorized access.',
        },
      ],
    },
    {
      id: 'privacy-how-used',
      heading: '4. How and Why Information Is Used',
      blocks: [
        {
          type: 'paragraph',
          text: 'Information entered in the Opastar Accounts interface is validated locally today and, once backend services are connected, will be used strictly for legitimate service and security purposes, including:',
        },
        {
          type: 'list',
          items: [
            'Verifying eligibility requirements, such as confirming that users meet the minimum age requirement.',
            'Enforcing username format standards and protecting reserved or impersonation-sensitive usernames.',
            'Authenticating sign-in attempts, securing sessions, and preventing automated abuse or unauthorized access.',
            'Sending essential recovery or account security communications when email services are active.',
            'Operating connected Opastar ecosystem applications according to your account settings.',
          ],
        },
      ],
    },
    {
      id: 'privacy-storage-security',
      heading: '5. Data Storage, Hosting, and Security Practices',
      blocks: [
        {
          type: 'paragraph',
          text: 'During the current frontend-only stage, registration and login inputs are held exclusively in active browser memory and are cleared when the page is refreshed or closed. No registration data or passwords are written to browser persistent storage or remote databases.',
        },
        {
          type: 'paragraph',
          text: 'When backend infrastructure is introduced, Opastar intends to implement appropriate technical and organizational safeguards—such as secure credential hashing, transport security, access controls, and rate limiting—aligned with our hosting environment ([Insert Hosting Provider and Region Details]). Specific security certifications or encryption mechanisms will be documented only once implemented and verified.',
        },
      ],
    },
    {
      id: 'privacy-sharing',
      heading: '6. Data Sharing and Third-Party Service Providers',
      blocks: [
        {
          type: 'paragraph',
          text: 'Opastar does not sell personal information. During the current frontend-only phase, no user-entered account data is transmitted to or shared with third-party service providers.',
        },
        {
          type: 'paragraph',
          text: 'When live backend, email delivery, hosting, or bot-protection services are connected in future releases, limited personal data may be processed by vetted service providers acting on Opastar’s instructions under appropriate confidentiality and data protection obligations ([Insert Approved Service Providers / Sub-processor Categories]). Opastar may also disclose information where strictly required by applicable law or valid legal process.',
        },
      ],
    },
    {
      id: 'privacy-retention',
      heading: '7. Data Retention and Deletion',
      blocks: [
        {
          type: 'paragraph',
          text: 'Because the current application does not persist registration or authentication data, any information you enter is discarded when your active browser session ends or refreshes.',
        },
        {
          type: 'paragraph',
          text: 'Once live Opastar Accounts are operational, personal information will be retained only for as long as necessary to maintain your active account, meet security and fraud-prevention needs, or satisfy legal obligations ([Insert Specific Retention Periods and Deletion Grace Window]). You will be able to request account closure and data deletion through account controls or our official privacy contact.',
        },
      ],
    },
    {
      id: 'privacy-rights',
      heading: '8. Your Privacy Rights',
      blocks: [
        {
          type: 'paragraph',
          text: 'Depending on your jurisdiction and applicable data protection laws, you may have rights regarding your personal information once account data is stored on live systems, including:',
        },
        {
          type: 'list',
          items: [
            'The right to access personal information held about you.',
            'The right to request correction of inaccurate or incomplete information.',
            'The right to request deletion of your account and personal information.',
            'The right to request a portable copy (export) of your account information, where applicable.',
            'The right to object to or restrict certain processing, or withdraw consent where processing is based on consent.',
          ],
        },
        {
          type: 'paragraph',
          text: 'To inquire about or exercise applicable privacy rights, contact opastarhq@opastar.com.',
        },
      ],
    },
    {
      id: 'privacy-cookies',
      heading: '9. Cookies and Local Browser Storage',
      blocks: [
        {
          type: 'paragraph',
          text: 'Opastar does not currently use advertising cookies, cross-site tracking cookies, or third-party marketing trackers.',
        },
        {
          type: 'paragraph',
          text: 'The interface currently stores only a single visual preference key ("opastar-theme") in your browser’s localStorage to remember whether you selected Light, Dark, or Auto (System) appearance. Personal registration and login inputs are not stored in localStorage, sessionStorage, IndexedDB, or cookies. If essential authentication cookies are introduced when live sign-in launches, this policy will be updated accordingly.',
        },
      ],
    },
    {
      id: 'privacy-transfers',
      heading: '10. International Data Transfers',
      blocks: [
        {
          type: 'paragraph',
          text: 'When Opastar launches live cloud services, infrastructure and service providers may operate in jurisdictions outside your country or region of residence ([Insert Primary Hosting Jurisdiction]). Where international transfers occur, Opastar will apply legally recognized safeguards required by applicable data protection laws ([Insert Applicable Transfer Safeguards]).',
        },
      ],
    },
    {
      id: 'privacy-children',
      heading: "11. Children's Privacy and Minimum Age",
      blocks: [
        {
          type: 'paragraph',
          text: 'Opastar Accounts is not intended for children under the age of 13 (or a higher minimum age where mandated by local law). Registration validates date of birth and prevents anyone under 13 years of age from proceeding.',
        },
        {
          type: 'paragraph',
          text: 'Once live account storage is active, if you believe a child under the applicable minimum age has submitted personal information, please contact opastarhq@opastar.com so we can review and remove such data promptly.',
        },
      ],
    },
    {
      id: 'privacy-breach',
      heading: '12. Security Incidents and Data Breach Handling',
      blocks: [
        {
          type: 'paragraph',
          text: 'When live systems process user data, Opastar will maintain procedures to investigate suspected unauthorized access or security incidents, mitigate potential harm, and notify affected users and competent regulatory authorities within timeframes required by applicable law.',
        },
      ],
    },
    {
      id: 'privacy-changes',
      heading: '13. Changes to This Privacy Policy',
      blocks: [
        {
          type: 'paragraph',
          text: 'We may update this Privacy Policy as Opastar transitions from Private Beta to live backend services or as legal requirements evolve. Material updates will be reflected in a new version number and "Last Updated" date, and reasonable notice will be provided through the website or account portal.',
        },
      ],
    },
    {
      id: 'privacy-contact',
      heading: '14. Contact and Privacy Complaints',
      blocks: [
        {
          type: 'paragraph',
          text: 'If you have questions, requests, or complaints regarding this Privacy Policy or how your information is handled, please contact:',
        },
        {
          type: 'details',
          rows: [
            { label: 'Brand', value: 'Opastar' },
            { label: 'Legal Entity', value: '[Insert Legal Entity Name]' },
            { label: 'Privacy Contact Email', value: 'opastarhq@opastar.com' },
            { label: 'Support Contact Email', value: 'opastarhq@opastar.com' },
            { label: 'Mailing Address', value: '[Insert Registered Business Address]' },
          ],
        },
        {
          type: 'paragraph',
          text: 'Where applicable under local data protection law, you also retain the right to lodge a complaint with your local supervisory or data protection authority.',
        },
      ],
    },
  ],
};

export const ACCEPTABLE_USE_DOCUMENT: LegalDocument = {
  meta: {
    id: 'acceptable-use',
    policyName: 'Acceptable Use Policy',
    version: '1.0',
    stage: 'Private Beta',
    effectiveDate: 'July 30, 2026',
    lastUpdated: 'July 30, 2026',
    path: '/acceptable-use',
    intro:
      'This Acceptable Use Policy sets clear standards for safe, lawful, and respectful use of Opastar websites, accounts, and connected ecosystem services.',
  },
  sections: [
    {
      id: 'aup-purpose',
      heading: '1. Purpose and Scope',
      blocks: [
        {
          type: 'paragraph',
          text: 'This Acceptable Use Policy ("AUP") applies to anyone accessing or using Opastar websites, Opastar Accounts, and connected applications across the Opastar ecosystem during Private Beta and beyond.',
        },
        {
          type: 'paragraph',
          text: 'By accessing or using Opastar, you agree to abide by these rules alongside our Terms and Conditions.',
        },
      ],
    },
    {
      id: 'aup-fraud',
      heading: '2. Fraud, Scams, and Impersonation',
      blocks: [
        { type: 'paragraph', text: 'You must not use Opastar to deceive, defraud, or mislead others. Prohibited conduct includes:' },
        {
          type: 'list',
          items: [
            'Impersonating any individual, Opastar team member, support representative, organization, or brand.',
            'Registering or attempting to use reserved, official, or deceptive usernames designed to confuse others.',
            'Conducting financial scams, identity theft, fake verification schemes, or fraudulent transactions.',
          ],
        },
      ],
    },
    {
      id: 'aup-unauthorized-access',
      heading: '3. Unauthorized Access and Account Abuse',
      blocks: [
        { type: 'paragraph', text: 'You must respect account boundaries and access controls. You may not:' },
        {
          type: 'list',
          items: [
            'Access, attempt to access, or use another person’s Opastar Account without authorization.',
            'Share, sell, trade, or transfer account access in ways that violate security or eligibility rules.',
            'Use automated scripts, credential stuffing, brute-force attacks, or bulk account creation to abuse registration or sign-in systems.',
          ],
        },
      ],
    },
    {
      id: 'aup-malware',
      heading: '4. Malware, Viruses, and Malicious Software',
      blocks: [
        {
          type: 'paragraph',
          text: 'You must not upload, transmit, link to, or distribute viruses, worms, trojans, ransomware, spyware, or any code intended to harm, surveil, or compromise user devices or Opastar infrastructure.',
        },
      ],
    },
    {
      id: 'aup-spam-phishing',
      heading: '5. Spam, Phishing, and Deceptive Communication',
      blocks: [
        { type: 'paragraph', text: 'You must not use Opastar services or account identities to:' },
        {
          type: 'list',
          items: [
            'Send unsolicited bulk messages, spam, or automated promotional solicitations.',
            'Create or distribute phishing pages, fake login prompts, or deceptive messages intended to harvest passwords, recovery emails, or verification codes.',
            'Spoof Opastar domains, headers, or official communications.',
          ],
        },
      ],
    },
    {
      id: 'aup-harassment',
      heading: '6. Harassment, Threats, and Abusive Behavior',
      blocks: [
        {
          type: 'paragraph',
          text: 'Opastar does not tolerate harassment, hate speech, intimidation, threats of violence, doxxing, or targeted abuse against other users, developers, or Opastar personnel.',
        },
      ],
    },
    {
      id: 'aup-ip',
      heading: '7. Intellectual Property Infringement',
      blocks: [
        {
          type: 'paragraph',
          text: 'You must not use Opastar to infringe copyrights, trademarks, patents, trade secrets, or other intellectual property rights belonging to Opastar or third parties.',
        },
      ],
    },
    {
      id: 'aup-privacy',
      heading: '8. Privacy Violations and Unauthorized Data Collection',
      blocks: [
        { type: 'paragraph', text: 'You must respect the privacy of others. You may not:' },
        {
          type: 'list',
          items: [
            'Collect, scrape, harvest, or index personal information of Opastar users without authorization.',
            'Publish or share private personal data of another individual without lawful authority or consent.',
          ],
        },
      ],
    },
    {
      id: 'aup-disruption',
      heading: '9. Service Disruption, Exploitation, and Security Bypass',
      blocks: [
        { type: 'paragraph', text: 'You must not interfere with the integrity or availability of Opastar. Prohibited actions include:' },
        {
          type: 'list',
          items: [
            'Launching denial-of-service (DoS/DDoS) attacks or intentionally overloading infrastructure.',
            'Probing, scanning, or testing system vulnerabilities without prior written authorization.',
            'Bypassing rate limits, age-eligibility restrictions, reserved-username protections, or authentication safeguards.',
            'Exploiting bugs or unintended behaviors for personal gain or service disruption.',
          ],
        },
      ],
    },
    {
      id: 'aup-illegal',
      heading: '10. Illegal Content and Unlawful Activities',
      blocks: [
        {
          type: 'paragraph',
          text: 'You must not use Opastar to store, share, promote, or facilitate any content or activity that violates applicable local, national, or international laws.',
        },
      ],
    },
    {
      id: 'aup-reporting',
      heading: '11. Reporting Suspected Violations',
      blocks: [
        {
          type: 'paragraph',
          text: 'If you encounter suspected abuse, impersonation, security vulnerabilities, or violations of this Acceptable Use Policy, please report the details responsibly using the contact below:',
        },
        {
          type: 'details',
          rows: [
            { label: 'Brand', value: 'Opastar' },
            { label: 'Abuse / Safety Contact', value: 'opastarhq@opastar.com' },
            { label: 'Support Contact', value: 'opastarhq@opastar.com' },
          ],
        },
      ],
    },
    {
      id: 'aup-enforcement',
      heading: '12. Enforcement Actions',
      blocks: [
        {
          type: 'paragraph',
          text: 'Opastar may investigate suspected violations of this policy and take proportionate action as reasonably necessary to protect users and platform integrity, including:',
        },
        {
          type: 'list',
          items: [
            'Issuing formal warnings or requiring corrective action.',
            'Restricting specific account features or Private Beta access.',
            'Reclaiming or restricting deceptive or infringing usernames.',
            'Temporarily suspending or permanently terminating an account.',
            'Reporting unlawful activity to appropriate legal authorities where required by law.',
          ],
        },
      ],
    },
  ],
};

export const ALL_LEGAL_POLICIES: PolicyMetadata[] = [
  TERMS_DOCUMENT.meta,
  PRIVACY_DOCUMENT.meta,
  ACCEPTABLE_USE_DOCUMENT.meta,
];
