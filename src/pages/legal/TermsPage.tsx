import React from 'react';
import { TERMS_DOCUMENT } from '../../content/legalPolicies';
import { LegalDocumentPage } from './LegalDocumentPage';

export function TermsPage() {
  return <LegalDocumentPage document={TERMS_DOCUMENT} />;
}
