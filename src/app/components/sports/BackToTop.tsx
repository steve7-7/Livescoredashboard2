import React, { useState, useEffect } from 'react';
import { ChevronUp } from 'lucide-react';

const BackToTop: React.FC = () => {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setVisible(window.scrollY > 500);
    };
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  if (!visible) return null;

  return (
    <button
      onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
      className="fixed bottom-20 right-6 z-50 w-12 h-12 sm:bottom-6 rounded-xl bg-accent text-white shadow-lg shadow-accent/25 hover:bg-accent transition-all flex items-center justify-center animate-in"
    >
      <ChevronUp className="w-5 h-5" />
    </button>
  );
};

export default BackToTop;
