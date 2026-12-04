import React from 'react';

export type LegalDocument = 'terms' | 'privacy' | 'refunds';

interface LegalPageProps {
  document: LegalDocument;
  onNavigate: (path: string) => void;
}

interface LegalSection {
  title: string;
  paragraphs?: string[];
  bullets?: string[];
}

interface LegalDocumentContent {
  title: string;
  introduction: string;
  sections: LegalSection[];
}

const LAST_UPDATED = '4 December 2026';

const documents: Record<LegalDocument, LegalDocumentContent> = {
  terms: {
    title: 'Terms of Service',
    introduction: 'These Terms explain how you may use SUSU Savings Vault and the responsibilities of members, agents, and the platform operator.',
    sections: [
      {
        title: '1. Operator and acceptance',
        paragraphs: [
          'SUSU Savings Vault is operated by [Legal Operator Name] (“we”, “us”, or “our”). Contact [Support Email] with questions about these Terms.',
          'By using the app, creating an account, joining a group, or making a payment, you agree to these Terms and the Privacy Policy. If you do not agree, do not use the service.'
        ]
      },
      {
        title: '2. What the service does',
        paragraphs: [
          'The app provides tools for agents to organize Susu groups, invite members, record contributions, show slot and payout schedules, and communicate group information. A person may hold more than one slot, each with its own contribution and payout schedule.',
          'The app is a record-keeping and coordination service. It is not a bank, does not offer a deposit account or loan, and does not promise a return or guarantee that a member or agent will meet their obligations.'
        ]
      },
      {
        title: '3. Group rules, contributions, and payouts',
        paragraphs: [
          'Before joining, review the group’s contribution amount, payment dates, fees, missed-payment rules, slot assignments, payout order, and dispute process with its agent. The group’s agreed rules apply in addition to these Terms, provided they do not conflict with applicable law.',
          'Agents manage group operations, including offline cash records and the distribution of payouts to members. The app may record payment and payout statuses, but a status in the app is not a guarantee that money has reached a recipient. Contact the agent and retain your payment confirmation or receipt if you need to verify a transfer.',
          'Online payments are processed through Paystack or another provider shown at checkout. The provider’s terms also apply. Check the amount and any fee shown before confirming a transaction.'
        ]
      },
      {
        title: '4. Accounts and acceptable use',
        bullets: [
          'Provide accurate information and keep your sign-in details and invite code confidential.',
          'Only use an account or payment method that you are authorized to use.',
          'Do not falsify contribution or payout records, impersonate another person, interfere with the service, or use it unlawfully.',
          'Agents must use the service honestly, keep group records accurate, and handle member information only for legitimate group or service purposes.'
        ]
      },
      {
        title: '5. Service availability and account action',
        paragraphs: [
          'We may update, suspend, or restrict parts of the service for maintenance, security, legal compliance, or misuse. We will take reasonable steps to avoid unnecessary disruption, but continuous availability is not guaranteed.',
          'You may stop using the service at any time. We may suspend access where necessary to protect users or comply with law. Ending app access does not cancel payment obligations or group arrangements already agreed.'
        ]
      },
      {
        title: '6. Disclaimers and liability',
        paragraphs: [
          'The service is provided as an organizational tool. To the extent allowed by law, we do not guarantee uninterrupted access, the accuracy of information entered by users, group solvency, or that contributions or payouts will be made on schedule.',
          'Nothing in these Terms limits a right or remedy that cannot lawfully be limited. Subject to that, we are not responsible for losses caused by another user’s failure to pay or distribute funds, a payment provider’s actions, or group rules that we do not control.'
        ]
      },
      {
        title: '7. Governing law and changes',
        paragraphs: [
          'These Terms are governed by the laws of Ghana, subject to any mandatory consumer protections that apply to you. Disputes should first be raised with [Support Email] so we can try to resolve them.',
          'We may revise these Terms as the service changes or the law requires. We will update the date above when we publish a revision. Continued use after an update means you accept the revised Terms, where permitted by law.'
        ]
      }
    ]
  },
  privacy: {
    title: 'Privacy Policy',
    introduction: 'This Policy describes what personal information SUSU Savings Vault handles, why it is used, and the choices available to you.',
    sections: [
      {
        title: '1. Who is responsible',
        paragraphs: [
          '[Legal Operator Name] operates SUSU Savings Vault and is responsible for handling information through the service. For privacy requests, contact [Support Email].'
        ]
      },
      {
        title: '2. Information we handle',
        bullets: [
          'Account and contact details, such as name, email address, phone number, login identifiers, and profile image.',
          'Susu group information, including group membership, slot names, contribution amounts, payment dates, payout schedules, payment confirmations, and transaction references.',
          'Agent verification information, which may include date of birth, identity document details and images, selfie, residential and digital address, occupation, business details, settlement account details, and next-of-kin or guarantor contact information.',
          'Messages and information you send to support or through group communications.',
          'Essential authentication and payment-return information stored in your browser, plus technical and diagnostic information handled by the service providers that operate the app.'
        ]
      },
      {
        title: '3. How we use information',
        paragraphs: [
          'We use information to create and secure accounts, operate groups and slots, maintain contribution and payout records, verify online payments, support agents and members, review agent applications, respond to disputes, prevent misuse, and meet legal obligations.'
        ]
      },
      {
        title: '4. When information is shared',
        bullets: [
          'With the agent and administrators responsible for the relevant group or platform, so they can administer memberships, contributions, schedules, and support.',
          'With other group participants when the app displays shared group or payout-schedule information.',
          'With service providers needed to run the app, including Supabase for application data and authentication, Paystack for online payment processing, and the support or hosting services enabled by the operator.',
          'When required by law, to protect users or the service, or as part of a business transfer where lawful.'
        ],
        paragraphs: [
          'Payment card and mobile-money credentials are entered with the payment provider. The app receives transaction information needed to verify and record a payment; it is not intended to store raw card credentials. We do not sell personal information.'
        ]
      },
      {
        title: '5. Storage, security, and retention',
        paragraphs: [
          'Information is stored and processed using the app’s service providers, which may process it in countries outside Ghana. Online systems and data transmission carry inherent risks, and no internet service can guarantee absolute security.',
          'We retain information for as long as needed to provide the service, administer group and payment records, resolve disputes, and meet legal or accounting requirements. Retention periods may therefore differ by record type.'
        ]
      },
      {
        title: '6. Your choices and requests',
        paragraphs: [
          'You may ask to access or correct your personal information, or request deletion where applicable. Some financial, security, or legal records may need to be retained. Send requests to [Support Email]; we may need to verify your identity before acting.'
        ]
      },
      {
        title: '7. Information about other people',
        paragraphs: [
          'Agents who enter information about a member, next of kin, or guarantor must have authority to provide it and should tell that person how their information will be used. Do not provide another person’s information unless it is needed for a legitimate group or verification purpose.'
        ]
      },
      {
        title: '8. Changes',
        paragraphs: [
          'We may update this Policy when our practices or legal requirements change. The updated date at the top identifies the current version. Contact [Support Email] if you have questions or privacy concerns.'
        ]
      }
    ]
  },
  refunds: {
    title: 'Refund Policy',
    introduction: 'This Policy explains how to raise a payment problem. It does not replace the contribution, payout, or dispute rules agreed with your Susu group.',
    sections: [
      {
        title: '1. Contributions and group arrangements',
        paragraphs: [
          'Susu contributions are made for a member’s group and payout schedule. Agents administer the group and distribute payouts; the app records activity but does not promise that group funds can be recovered or that a payout will be made.',
          'There is no general right to withdraw a contribution simply because you change your mind or leave a group. Requests to return contributions are handled under the group’s agreed rules and applicable law. Contact your agent first and keep written records of the request and response.'
        ]
      },
      {
        title: '2. Duplicate, failed, or unrecognized online payments',
        paragraphs: [
          'If you were charged more than once for the same contribution, a payment failed but money was debited, or you do not recognize a transaction, contact your agent and [Support Email]. Include the payment date, amount, group, and Paystack reference if available. Do not share your password, PIN, or full card details.',
          'We will review the app record and available payment-provider information. If a duplicate or failed charge is confirmed, we will work with the payment provider and relevant agent to correct the record and arrange any refund or reversal permitted by the provider and applicable law. A payment status may take time to update while it is being verified.'
        ]
      },
      {
        title: '3. Fees',
        paragraphs: [
          'Any platform or payment-provider fee should be shown before an online payment is confirmed. Fees for a completed transaction are not generally refundable. If a charge is confirmed to be duplicate, failed, or made in error, the fee will be reviewed with the payment provider and refunded only where the provider and applicable law allow it.'
        ]
      },
      {
        title: '4. Payout disputes',
        paragraphs: [
          'For a payout that is late, incomplete, or marked paid when you have not received it, contact the group agent and request the transfer confirmation or receipt. You may also contact [Support Email] to report the issue. The platform can review its records but cannot promise recovery of funds handled by a group or agent.'
        ]
      },
      {
        title: '5. Review and outcome',
        paragraphs: [
          'Each report is reviewed using the information available from the app, the agent, and the payment provider. We will explain the outcome and any next steps through the contact details you provide. Refunds, reversals, or adjustments are subject to payment-provider processing and applicable law; no fixed processing time is promised by this Policy.'
        ]
      },
      {
        title: '6. Contact',
        paragraphs: [
          'For payment or refund questions, contact your group agent and [Support Email]. Include only the information needed to identify the transaction; never send passwords, PINs, or full payment-card details.'
        ]
      }
    ]
  }
};

const policyPaths: Record<LegalDocument, string> = {
  terms: '/terms-of-service',
  privacy: '/privacy-policy',
  refunds: '/refund-policy'
};

export const LegalPage: React.FC<LegalPageProps> = ({ document, onNavigate }) => {
  const content = documents[document];

  return (
    <article className="legal-page" style={{ maxWidth: '900px', margin: '0 auto', paddingBottom: '2rem' }}>
      <div style={{ marginBottom: '1.5rem' }}>
        <span className="badge-member">SUSU SAVINGS VAULT</span>
        <h1 style={{ fontSize: '2.3rem', margin: '0.5rem 0' }}>{content.title}</h1>
        <p style={{ color: 'var(--color-slate-500)', fontSize: '0.85rem' }}>Last updated: {LAST_UPDATED}</p>
        <p style={{ color: 'var(--color-slate-600)', lineHeight: 1.7, marginTop: '0.75rem' }}>{content.introduction}</p>
      </div>

      <div role="note" style={{ padding: '0.9rem 1rem', border: '1px solid var(--color-gold-300)', background: 'var(--color-gold-50)', borderRadius: 'var(--radius-md)', color: 'var(--color-slate-700)', marginBottom: '1.5rem', lineHeight: 1.6 }}>
        <strong>Publication notice:</strong> Replace [Legal Operator Name] and [Support Email] with your verified business details. Have these policies reviewed by a Ghana-qualified legal professional before relying on them.
      </div>

      <nav aria-label="Legal policies" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '1.25rem' }}>
        {([
          ['terms', 'Terms of Service'],
          ['privacy', 'Privacy Policy'],
          ['refunds', 'Refund Policy']
        ] as [LegalDocument, string][]).map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={document === key ? 'btn-gold' : 'btn-outline'}
            onClick={() => onNavigate(policyPaths[key])}
            aria-current={document === key ? 'page' : undefined}
          >
            {label}
          </button>
        ))}
      </nav>

      <div style={{ display: 'grid', gap: '1rem' }}>
        {content.sections.map((section) => (
          <section className="card" key={section.title} style={{ padding: '1.25rem 1.5rem' }}>
            <h2 style={{ fontSize: '1.1rem', marginBottom: '0.6rem' }}>{section.title}</h2>
            {section.paragraphs?.map((paragraph) => (
              <p key={paragraph} style={{ color: 'var(--color-slate-600)', lineHeight: 1.7, margin: '0.45rem 0' }}>{paragraph}</p>
            ))}
            {section.bullets && (
              <ul style={{ color: 'var(--color-slate-600)', lineHeight: 1.8, paddingLeft: '1.25rem', margin: '0.5rem 0' }}>
                {section.bullets.map((bullet) => <li key={bullet}>{bullet}</li>)}
              </ul>
            )}
          </section>
        ))}
      </div>

      <p style={{ color: 'var(--color-slate-500)', fontSize: '0.8rem', lineHeight: 1.6, marginTop: '1.25rem' }}>
        These pages are provided for general information and are not a substitute for legal advice. Contact [Support Email] with questions.
      </p>
    </article>
  );
};
