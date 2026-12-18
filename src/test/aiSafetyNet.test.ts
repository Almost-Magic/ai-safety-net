import { describe, it, expect } from 'vitest';
import JSZip from 'jszip';
import { calculateRiskProfile } from '@/generators/riskCalculation';
import { generateGovernancePack } from '@/generators/documentGenerator';
import type { UserAnswers } from '@/types/assessment';

function blobToArrayBuffer(blob: Blob): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });
}

const smallAccountingAnswers: UserAnswers = {
  businessName: 'Harbour Lane Accounting',
  industry: 'accounting',
  businessSize: 'micro',
  state: 'NSW',
  currentAIUsage: 'informal',
  aiToolsInUse: ['chatgpt'],
  aiUsagePurposes: ['writing', 'research'],
  dataSensitivity: ['financial', 'personal'],
  dataVolumeAndSensitivity: 'low_medium',
  regulatoryLevel: 'professional',
  complianceRequirements: ['privacy_act'],
  clientsInRegulatedIndustries: 'few_none',
  isServiceProvider: 'not_provider',
  aiIncidentHistory: 'none',
  existingPolicies: 'none',
  governanceOwnership: 'owner',
  implementationCapacity: 'moderate',
};

const lowRiskCafeAnswers: UserAnswers = {
  businessName: 'Sunny Corner Cafe',
  industry: 'hospitality',
  businessSize: 'micro',
  state: 'VIC',
  currentAIUsage: 'none',
  aiToolsInUse: [],
  aiUsagePurposes: ['marketing'],
  dataSensitivity: ['none'],
  dataVolumeAndSensitivity: 'low_low',
  regulatoryLevel: 'light',
  complianceRequirements: [],
  clientsInRegulatedIndustries: 'few_none',
  isServiceProvider: 'not_provider',
  aiIncidentHistory: 'none',
  existingPolicies: 'basic',
  governanceOwnership: 'owner',
  implementationCapacity: 'limited',
};

const criticalHealthcareAnswers: UserAnswers = {
  businessName: 'Metro Health Partners',
  industry: 'healthcare',
  businessSize: 'large',
  state: 'NSW',
  currentAIUsage: 'informal',
  aiToolsInUse: ['chatgpt', 'claude'],
  aiUsagePurposes: ['analysis', 'customer_service'],
  dataSensitivity: ['health', 'children', 'financial'],
  dataVolumeAndSensitivity: 'high_high',
  regulatoryLevel: 'strict',
  complianceRequirements: ['privacy_act', 'health_records'],
  clientsInRegulatedIndustries: 'many_regulated',
  isServiceProvider: 'primary_provider',
  aiIncidentHistory: 'significant_incident',
  existingPolicies: 'none',
  governanceOwnership: 'committee',
  implementationCapacity: 'substantial',
};

describe('AI Safety Net risk calculation', () => {
  it('scores a low-risk small hospitality business as low', () => {
    const profile = calculateRiskProfile(lowRiskCafeAnswers);
    expect(profile.riskLevel).toBe('low');
    expect(profile.overallScore).toBeLessThan(40);
  });

  it('does not over-score a small 2-5 person accounting firm with no incidents as critical', () => {
    const profile = calculateRiskProfile(smallAccountingAnswers);
    expect(profile.riskLevel).not.toBe('critical');
    expect(profile.overallScore).toBeLessThan(80);
  });

  it('scores a large high-volume healthcare provider with prior incidents as critical', () => {
    const profile = calculateRiskProfile(criticalHealthcareAnswers);
    expect(profile.riskLevel).toBe('critical');
    expect(profile.overallScore).toBeGreaterThanOrEqual(80);
  });
});

describe('AI Safety Net document pack generation', () => {
  it('produces 32 valid DOCX files with populated table headers, Australian English, clean links, and zero HTML entities', async () => {
    const zipBlob = await generateGovernancePack(smallAccountingAnswers);
    const buffer = await blobToArrayBuffer(zipBlob);
    const zip = await JSZip.loadAsync(buffer);

    const docxEntries = Object.keys(zip.files).filter((name) => name.endsWith('.docx'));
    expect(docxEntries.length).toBe(32);

    const readme = await zip.file('README.md')?.async('string');
    expect(readme).toBeDefined();
    expect(readme).toContain('https://almost-magic.github.io/ai-safety-net/');
    expect(readme).not.toContain('https://almostmagic.github.io');

    for (const entry of docxEntries) {
      const bytes = await zip.file(entry)!.async('uint8array');
      const inner = await JSZip.loadAsync(bytes);
      const docXml = await inner.file('word/document.xml')!.async('string');
      expect(docXml, `Double-escaped entity in ${entry}`).not.toMatch(/&amp;(amp|apos|quot|lt|gt);/);

      const parsed = new DOMParser().parseFromString(docXml, 'application/xml');
      const text = parsed.documentElement.textContent || '';
      expect(text, `Literal HTML entity in ${entry}`).not.toMatch(/&(amp|apos|quot|lt|gt);/);
      expect(text, `Dead URL in ${entry}`).not.toContain('almostmagic.github.io');
      expect(text, `Duplicated risk level in ${entry}`).not.toContain('HIGH CRITICAL');
      expect(text, `Duplicated risk level in ${entry}`).not.toContain('HIGH Critical');
      expect(text, `Grammar slip in ${entry}`).not.toContain('As a Accounting');
      expect(text, `Bracketed review date in ${entry}`).not.toContain('[every 4 months]');
      expect(text, `US spelling in ${entry}`).not.toMatch(/\b(organization|recognize|prioritize|customize|unauthorized)\b/i);
    }

    const p01Bytes = await zip.file('01_Policies/P01_AI_Usage_Policy.docx')!.async('uint8array');
    const p01Inner = await JSZip.loadAsync(p01Bytes);
    const p01Xml = await p01Inner.file('word/document.xml')!.async('string');
    expect(p01Xml).toContain('Role');
    expect(p01Xml).toContain('Responsibilities');
  }, 30000);
});
