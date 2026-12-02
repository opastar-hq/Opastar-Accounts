import React from 'react';
import { ACCEPTABLE_USE_DOCUMENT } from '../../content/legalPolicies';
import { LegalDocumentPage } from './LegalDocumentPage';

export function AcceptableUsePage() {
  return <LegalDocumentPage document={ACCEPTABLE_USE_DOCUMENT} />;
}
