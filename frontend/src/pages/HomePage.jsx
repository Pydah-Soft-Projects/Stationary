import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Shield, ArrowRight } from 'lucide-react';
import { apiUrl } from '../utils/api';

const fallbackHeader = 'Campo Stationary Portal';
const fallbackSubheader = 'Efficiently managing academic supplies, inventory, and student allocations in one unified platform.';

const HomePage = () => {
  const [branding, setBranding] = useState({
    header: '',
    subheader: '',
  });

  useEffect(() => {
    let isMounted = true;
    const fetchBranding = async () => {
      try {
        const res = await fetch(apiUrl('/api/settings'));
        if (!res.ok) return;
        const data = await res.json();
        if (!isMounted) return;
        
        const header = typeof data.appName === 'string' && data.appName.trim() 
          ? data.appName.trim() 
          : '';
        const subheader = typeof data.appSubheader === 'string' && data.appSubheader.trim()
          ? data.appSubheader.trim()
          : '';
        
        setBranding({
          header,
          subheader,
        });
      } catch (error) {
        console.warn('Failed to load branding settings:', error);
      }
    };

    fetchBranding();
    return () => {
      isMounted = false;
    };
  }, []);

  return (
    <div className="relative min-h-screen w-full flex flex-col items-center justify-center overflow-hidden">
      {/* Background Image */}
      <div 
        className="absolute inset-0 z-0"
        style={{
          backgroundImage: `url('/Stationary-landing-background.webp')`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }}
      />
      
      {/* Subtle overlay for text readability */}
      <div className="absolute inset-0 bg-black/25 z-10" />

      {/* Content */}
      <div className="relative z-20 text-center px-4 max-w-5xl">
        <h1 className="inline-block text-3xl sm:text-4xl md:text-5xl lg:text-6xl font-bold text-white mb-6 px-8 md:px-12 py-3.5 md:py-4 bg-white/10 backdrop-blur-sm border border-white/35 rounded-full tracking-wide shadow-2xl shadow-black/25">
          CAMPO STATIONARY PORTAL
        </h1>
        
        <p className="text-lg md:text-2xl text-white/95 mb-10 font-medium max-w-3xl mx-auto leading-relaxed drop-shadow-md">
          {branding.subheader || fallbackSubheader}
        </p>

        <div className="flex flex-col sm:flex-row gap-4 justify-center">
          <Link
            to="/login"
            className="inline-flex items-center justify-center gap-3 px-8 py-3.5 bg-[#1f7a4c] text-white rounded-xl text-base md:text-lg font-semibold hover:bg-[#19663f] transition-all duration-300 shadow-xl shadow-black/30 hover:-translate-y-1"
          >
            Access Portal
            <ArrowRight className="w-5 h-5" />
          </Link>
        </div>
      </div>

      {/* Footer Branding */}
      <div className="absolute bottom-6 left-0 right-0 z-20 text-center">
        <p className="text-white/75 text-xs md:text-sm font-medium tracking-[0.2em] uppercase drop-shadow">
          Powered by CAMPO
        </p>
      </div>
    </div>
  );
};

export default HomePage;