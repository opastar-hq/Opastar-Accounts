import React from 'react';
import { PRIVACY_DOCUMENT } from '../../content/legalPolicies';
import { LegalDocumentPage } from './LegalDocumentPage';

export function PrivacyPolicyPage() {
  return <LegalDocumentPage document={PRIVACY_DOCUMENT} />;
}
