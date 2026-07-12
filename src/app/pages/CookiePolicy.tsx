import React, { useState } from 'react';
import Header from '@/app/components/sports/Header';
import Footer from '@/app/components/sports/Footer';
import type { Sport } from '@/app/data/sportsData';

const CookiePolicy: React.FC = () => {
  const [activeSport, setActiveSport] = useState<Sport>('all');
  const [searchQuery, setSearchQuery] = useState('');

  return (
    <div className="min-h-screen bg-[#0d1117] text-white">
      <Header activeSport={activeSport} onSportChange={setActiveSport} searchQuery={searchQuery} onSearchChange={setSearchQuery} />
      
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-16">
        <h1 className="text-4xl font-black text-white mb-8">Cookie Policy</h1>
        <p className="text-gray-400 text-sm mb-8">Last updated: January 2026</p>

        <div className="space-y-8">
          <section>
            <h2 className="text-2xl font-bold text-white mb-4">1. What Are Cookies?</h2>
            <p className="text-gray-300 leading-relaxed">
              Cookies are small pieces of data stored on your browser or device. They help us remember information about you, such as your language preferences or login information. This makes your experience better and more personalized.
            </p>
          </section>

          <section>
            <h2 className="text-2xl font-bold text-white mb-4">2. Types of Cookies We Use</h2>
            <div className="space-y-4">
              <div>
                <h3 className="text-lg font-semibold text-white mb-2">Essential Cookies:</h3>
                <p className="text-gray-300">
                  These cookies are necessary for the website to function properly. They enable you to navigate the website and use its features.
                </p>
              </div>
              <div>
                <h3 className="text-lg font-semibold text-white mb-2">Performance Cookies:</h3>
                <p className="text-gray-300">
                  These cookies collect information about how you use our website. They help us understand user behavior and improve our services.
                </p>
              </div>
              <div>
                <h3 className="text-lg font-semibold text-white mb-2">Functional Cookies:</h3>
                <p className="text-gray-300">
                  These cookies allow us to remember your choices and preferences, such as your language or region, to personalize your experience.
                </p>
              </div>
              <div>
                <h3 className="text-lg font-semibold text-white mb-2">Advertising Cookies:</h3>
                <p className="text-gray-300">
                  These cookies are used to deliver advertisements that are relevant to you and your interests.
                </p>
              </div>
            </div>
          </section>

          <section>
            <h2 className="text-2xl font-bold text-white mb-4">3. How Long Do Cookies Last?</h2>
            <p className="text-gray-300 leading-relaxed">
              Some cookies are "session cookies" and exist only while your browser is open. Other cookies are "persistent cookies" and remain on your device until they expire or you delete them.
            </p>
          </section>

          <section>
            <h2 className="text-2xl font-bold text-white mb-4">4. Managing Your Cookies</h2>
            <p className="text-gray-300 leading-relaxed mb-3">
              Most web browsers allow you to control cookies through your browser settings. You can:
            </p>
            <ul className="list-disc list-inside text-gray-300 space-y-2 ml-4">
              <li>View what cookies you have</li>
              <li>Delete existing cookies</li>
              <li>Block certain cookies</li>
              <li>Configure notifications when you receive new cookies</li>
            </ul>
            <p className="text-gray-300 leading-relaxed mt-4">
              Please note that disabling cookies may affect the functionality of the website.
            </p>
          </section>

          <section>
            <h2 className="text-2xl font-bold text-white mb-4">5. Third-Party Cookies</h2>
            <p className="text-gray-300 leading-relaxed">
              Some cookies on our website are set by third parties, such as analytics providers. We do not have complete control over these cookies, and we recommend reviewing the privacy policies of these third parties.
            </p>
          </section>

          <section>
            <h2 className="text-2xl font-bold text-white mb-4">6. Changes to This Cookie Policy</h2>
            <p className="text-gray-300 leading-relaxed">
              We may update this Cookie Policy from time to time. We will notify you of any significant changes by posting the updated policy on this page.
            </p>
          </section>

          <section>
            <h2 className="text-2xl font-bold text-white mb-4">7. Contact Us</h2>
            <p className="text-gray-300 leading-relaxed">
              If you have any questions about this Cookie Policy, please contact us at support@scorehub.com.
            </p>
          </section>
        </div>
      </div>

      <Footer />
    </div>
  );
};

export default CookiePolicy;
