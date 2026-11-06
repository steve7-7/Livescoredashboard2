import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Link } from 'react-router';
import { PageShell } from '../components/ui/PageShell';

interface FAQItem {
  question: string;
  answer: string;
}

const HelpCenter: React.FC = () => {
  const [expandedIndex, setExpandedIndex] = useState<number | null>(null);

  const faqs: FAQItem[] = [
    {
      question: "How do I create an account?",
      answer: "To create an account, click the 'Sign Up' button in the header and fill in your email and password. You'll receive a confirmation email to verify your account."
    },
    {
      question: "How do I get score alerts?",
      answer: "Follow teams in Settings to see in-app match alerts. If supported by your browser, you can also enable browser notifications while the site is open. Email and SMS match alerts are not available yet."
    },
    {
      question: "Is ScoreHub free to use?",
      answer: "Live scores and basic match information are free. Premium access is a one-time 24-hour pass (KSh 100 or $0.99); it does not renew automatically."
    },
    {
      question: "How often are scores updated?",
      answer: "Where live providers are available, the match board checks for updates about every 30 seconds. We label cached or demo data if the live feed is unavailable."
    },
    {
      question: "Can I customize which sports I see?",
      answer: "Use the sport and status filters on the match board, and follow teams in Settings to see their matches first. Find league-specific pages in Popular Leagues on the Match Center page."
    },
    {
      question: "How do I reset my password?",
      answer: "While signed in, open Settings and use Change under Security. If you cannot sign in, use the Forgot Password link on the sign-in form to request a reset email."
    },
    {
      question: "What payment methods do you accept?",
      answer: "Premium checkout is handled by Paystack. Available payment methods are shown by Paystack at checkout; ScoreHub does not collect your card details."
    },
    {
      question: "Do I need to cancel my premium pass?",
      answer: "No. The premium pass is a one-time purchase that expires after 24 hours. It does not auto-renew, so there is nothing to cancel. View your access and payment history from Settings."
    },
    {
      question: "Why isn't my team showing in the app?",
      answer: "We cover hundreds of teams and leagues worldwide. If your team is missing, you can suggest it through our feedback form, and we'll work on adding it."
    },
    {
      question: "Where does ScoreHub's news come from?",
      answer: "Headlines are aggregated from ESPN's public news feed and sorted by publish time. Every story links through to the original publisher, and each club has its own news page — try /team/arsenal or /team/manchester-united for team-specific headlines."
    },
    {
      question: "What does 'demo data' or 'cached data' mean?",
      answer: "If a live provider is unavailable, the board falls back to cached or sample data and labels it clearly on the page. We never present demo content as live. When you see the live indicator, the numbers are from the connected provider."
    },
    {
      question: "How do referrals work?",
      answer: "Signed-in users get a referral link from their account. When someone signs up through it and purchases a Premium pass, the referrer earns 15% cash commission on every verified Premium-pass purchase. Signup alone does not earn a reward. Add M-Pesa or bank details at KSh 300 and request a payout from KSh 3,000, subject to review and service activation. Transfers are not automatic. Referral codes are remembered in your browser if you click a referral link before signing up."
    },
    {
      question: "How do I report a technical issue?",
      answer: "Use the Contact page's form or email support@scorehub.app with details of the issue."
    }
  ];

  return (
    <PageShell title="Help Center" subtitle="Find answers to common questions about ScoreHub">
              <div className="space-y-4">
          {faqs.map((faq, index) => (
            <div
              key={index}
              className="bg-white/5 border border-white/10 rounded-lg overflow-hidden hover:border-white/20 transition-colors"
            >
              <button
                onClick={() => setExpandedIndex(expandedIndex === index ? null : index)}
                className="w-full px-6 py-4 flex items-center justify-between text-left hover:bg-white/5 transition-colors"
              >
                <span className="font-semibold text-white">{faq.question}</span>
                <ChevronDown
                  className={`w-5 h-5 text-white transition-transform ${
                    expandedIndex === index ? 'rotate-180' : ''
                  }`}
                />
              </button>
              {expandedIndex === index && (
                <div className="px-6 py-4 border-t border-white/10 bg-white/2.5">
                  <p className="text-white leading-relaxed">{faq.answer}</p>
                </div>
              )}
            </div>
          ))}
        </div>

        <div className="mt-12 bg-gradient-to-r from-accent/10 to-accent-deep/10 border border-accent/20 rounded-2xl p-8">
          <h2 className="text-2xl font-bold text-white mb-4">Still need help?</h2>
          <p className="text-white mb-6">
            If you couldn't find the answer you're looking for, our support team is here to help. Reach out to us through any of these channels:
          </p>
          <div className="space-y-3 text-white">
            <p><span className="font-semibold">Email:</span> <a href="mailto:support@scorehub.app" className="text-accent hover:underline">support@scorehub.app</a></p>
            <p><Link to="/contact" className="text-accent hover:underline">Send a message through the Contact page</Link></p>
          </div>
        </div>
      </PageShell>
  );
};

export default HelpCenter;
