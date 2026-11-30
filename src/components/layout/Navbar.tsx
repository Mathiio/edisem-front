import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Image } from '@/theme/components';
import Logo from '@/assets/svg/logo.svg';
import { ProfilDropdown } from '@/components/layout/ProfilDropdown';
import { SearchModal, SearchModalRef } from '@/components/features/shared/search/SearchModal';
import { useThemeMode } from '@/hooks/useThemeMode';
import { SunIcon, MoonIcon } from '@/components/ui/icons';
import { outlineIconButtonClass } from '@/theme/components/button';
import {
  CorpusMegaMenuPanel,
  CorpusMegaMenuTrigger,
  useCorpusMegaMenu,
} from '@/components/layout/CorpusMegaMenu';
import {
  DatavisMegaMenuPanel,
  DatavisMegaMenuTrigger,
  useDatavisMegaMenu,
} from '@/components/layout/DatavisMegaMenu';
import { MEGA_MENU_BACKDROP_CLASS } from '@/components/layout/megaMenuLayout';
import { Z_NAV_CLASS } from '@/components/layout/zLayers';

interface NavbarProps {
  onReady?: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({ onReady }) => {
  /** Opacité du fond navbar (0 = transparent, 1 = opaque) — liée au scroll, pas un seuil binaire. */
  const [navFill, setNavFill] = useState(0);
  const [megaBackdropMounted, setMegaBackdropMounted] = useState(false);
  const [megaBackdropOpacity, setMegaBackdropOpacity] = useState(0);
  const [seminarEditions, setSeminarEditions] = useState<{ to: string; label: string }[]>([]);
  const [colloqueEditions, setColloqueEditions] = useState<{ to: string; label: string }[]>([]);
  const [studyDayEditions, setStudyDayEditions] = useState<{ to: string; label: string }[]>([]);
  const searchModalRef = useRef<SearchModalRef>(null);
  const location = useLocation();
  const hasNotifiedReady = useRef(false);
  const corpusMenu = useCorpusMegaMenu();
  const datavisMenu = useDatavisMegaMenu();

  const isActive = useMemo(() => (path: string) => location.pathname === path, [location.pathname]);
  const isCorpusPathValue = useMemo(() => location.pathname.startsWith('/corpus'), [location.pathname]);
  const isDatavisPathValue = useMemo(() => location.pathname.startsWith('/visualisation'), [location.pathname]);

  useEffect(() => {
    corpusMenu.closeImmediately();
    datavisMenu.closeImmediately();
  }, [location.pathname, corpusMenu.closeImmediately, datavisMenu.closeImmediately]);

  const openCorpusMenu = () => {
    datavisMenu.closeImmediately();
    corpusMenu.openMenu();
  };

  const openDatavisMenu = () => {
    corpusMenu.closeImmediately();
    datavisMenu.openMenu();
  };

  useEffect(() => {
    const loadData = async () => {
      const { getNavbarEditions } = await import('@/services/Items');

      try {
        const sortedEditions = await getNavbarEditions();

        const seminars: { to: string; label: string }[] = [];
        const colloques: { to: string; label: string }[] = [];
        const studyDays: { to: string; label: string }[] = [];

        sortedEditions.forEach((e: any) => {
          const type = e.editionType?.toLowerCase() || '';
          const typeId = Number(e.editionTypeId);

          const item = {
            to: '',
            label: `Édition ${e.season} ${e.year}`,
          };

          if (typeId === 19394 || type.includes('colloque')) {
            item.to = `/corpus/colloques/edition/${e.id}`;
            colloques.push(item);
          } else if (typeId === 19393 || type.includes('journée')) {
            item.to = `/corpus/journees-etudes/edition/${e.id}`;
            studyDays.push(item);
          } else if (typeId === 19395 || type.includes('séminaire')) {
            item.to = `/corpus/seminaires/edition/${e.id}`;
            seminars.push(item);
          }
        });

        setSeminarEditions(seminars);
        setColloqueEditions(colloques);
        setStudyDayEditions(studyDays);

        if (onReady && !hasNotifiedReady.current) {
          hasNotifiedReady.current = true;
          onReady();
        }
      } catch (err) {
        console.error(err);
        if (onReady && !hasNotifiedReady.current) {
          hasNotifiedReady.current = true;
          onReady();
        }
      }
    };
    loadData();
  }, [onReady]);

  useEffect(() => {
    const range = 140;
    let raf = 0;
    const update = () => {
      const y = window.scrollY;
      const t = Math.min(1, Math.max(0, y / range));
      // Courbe douce : progression plus naturelle qu’un linéaire brutal
      const eased = t * t * (3 - 2 * t);
      setNavFill(eased);
    };
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(raf);
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        searchModalRef.current?.openWithSearch('');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const linkBaseClass =
    'cursor-pointer flex flex-row items-center justify-center px-3 py-2 text-base gap-2 min-h-11 text-c6 rounded-xl border-2 transition-all ease-in-out duration-200';
  const activeClass = 'bg-c2 border-c3';
  const hoverClass = 'hover:bg-c2 hover:border-c3 border-transparent';

  const megaMenuOpen = corpusMenu.isOpen || datavisMenu.isOpen;
  const { isDark, toggleThemeMode } = useThemeMode();
  const navSurface = Math.max(navFill, megaMenuOpen ? 1 : 0);

  useEffect(() => {
    if (megaMenuOpen) {
      setMegaBackdropMounted(true);
      const id = requestAnimationFrame(() => setMegaBackdropOpacity(1));
      return () => cancelAnimationFrame(id);
    }
    setMegaBackdropOpacity(0);
    const t = window.setTimeout(() => setMegaBackdropMounted(false), 220);
    return () => clearTimeout(t);
  }, [megaMenuOpen]);

  const dismissMegaMenus = () => {
    corpusMenu.closeImmediately();
    datavisMenu.closeImmediately();
  };

  return (
    <>
      {megaBackdropMounted ? (
        <div
          className={MEGA_MENU_BACKDROP_CLASS}
          style={{ opacity: megaBackdropOpacity }}
          aria-hidden
          onClick={dismissMegaMenus}
        />
      ) : null}

      <nav className={`sticky top-0 left-0 right-0 ${Z_NAV_CLASS} relative`}>
        <div
          aria-hidden
          className='pointer-events-none absolute inset-0 -z-10 bg-c1/95 backdrop-blur-sm shadow-lg'
          style={{ opacity: navSurface }}
        />
        <div className='max-w-screen-2xl mx-auto px-5 pt-4'>
          <div className='relative'>
            <div className='flex items-center justify-between pb-4'>
              <Link to='/' className='flex items-center gap-2'>
                <Image src={Logo} alt='Arcanes' className='h-8' />
                <div className='text-2xl text-c6 font-medium'>Arcanes</div>
              </Link>

              <div className='flex items-center gap-2.5'>
                <CorpusMegaMenuTrigger
                  isOpen={corpusMenu.isOpen}
                  isCorpusActive={isCorpusPathValue}
                  linkBaseClass={linkBaseClass}
                  activeClass={activeClass}
                  hoverClass={hoverClass}
                  onMouseEnter={openCorpusMenu}
                  onMouseLeave={corpusMenu.closeMenu}
                />

                <Link to='/intervenants' className={`${linkBaseClass} ${isActive('/intervenants') ? activeClass : hoverClass}`}>
                  Intervenants
                </Link>

                <DatavisMegaMenuTrigger
                  isOpen={datavisMenu.isOpen}
                  isDatavisActive={isDatavisPathValue}
                  linkBaseClass={linkBaseClass}
                  activeClass={activeClass}
                  hoverClass={hoverClass}
                  onMouseEnter={openDatavisMenu}
                  onMouseLeave={datavisMenu.closeMenu}
                />
                <Link to='/espace-etudiant' className={`${linkBaseClass} ${isActive('/espace-etudiant') ? activeClass : hoverClass}`}>
                  Espace étudiant
                </Link>
              </div>

              <div className='flex items-center gap-2.5'>
                <SearchModal ref={searchModalRef} />
                <button
                  type='button'
                  className={outlineIconButtonClass}
                  onClick={toggleThemeMode}
                  title={isDark ? 'Passer au thème clair' : 'Passer au thème sombre'}
                  aria-label={isDark ? 'Thème clair' : 'Thème sombre'}
                >
                  {isDark ? <SunIcon size={14} className='text-c6 shrink-0' /> : <MoonIcon size={14} className='text-c6 shrink-0' />}
                </button>
                <ProfilDropdown />
              </div>
            </div>

            <CorpusMegaMenuPanel
              isOpen={corpusMenu.isOpen}
              isClosing={corpusMenu.isClosing}
              seminarEditions={seminarEditions}
              colloqueEditions={colloqueEditions}
              studyDayEditions={studyDayEditions}
              onMouseEnter={openCorpusMenu}
              onMouseLeave={corpusMenu.closeMenu}
              onClose={corpusMenu.closeImmediately}
            />

            <DatavisMegaMenuPanel
              isOpen={datavisMenu.isOpen}
              isClosing={datavisMenu.isClosing}
              onMouseEnter={openDatavisMenu}
              onMouseLeave={datavisMenu.closeMenu}
              onClose={datavisMenu.closeImmediately}
            />
          </div>
        </div>
      </nav>
    </>
  );
};
