import { useState, useEffect } from 'react';

export function useLandscape() {
  const [isLandscape, setIsLandscape] = useState(false);
  const [isNarrowLandscape, setIsNarrowLandscape] = useState(false);

  useEffect(() => {
    function check() {
      const landscape = window.matchMedia('(orientation: landscape) and (max-height: 500px)').matches;
      const narrow = landscape && window.innerWidth < 900;
      setIsLandscape(landscape);
      setIsNarrowLandscape(narrow);
    }
    check();
    window.addEventListener('resize', check);
    window.addEventListener('orientationchange', check);
    return () => {
      window.removeEventListener('resize', check);
      window.removeEventListener('orientationchange', check);
    };
  }, []);

  return { isLandscape, isNarrowLandscape };
}
