import React, { useEffect, useState, useMemo } from 'react';
import { useLocation } from 'react-router-dom';
import { Layouts } from "@/components/layout/Layouts";
import * as Items from '@/services/Items';
import { motion, Variants } from 'framer-motion';
import { BackgroundEllipse } from '@/assets/svg/BackgroundEllipse';
import { ResourceCard, ResourceCardSkeleton } from '@/components/features/shared/corpus/ResourceCard';
import { getResourceConfigByCollectionUrl } from '@/config/resourceConfig';
import { FullCarrousel } from '@/components/ui/Carrousels';
import { Pagination } from '@/theme/components';
import { outlineButtonCompactClass } from '@/theme/components/button';

const ITEMS_PER_PAGE = 12;

const paginationClassNames = {
  wrapper: 'gap-1.5',
  item: '!min-w-9 !w-9 !h-9 !rounded-lg !bg-c2 !border-2 !border-c3 !text-c6 !shadow-none !cursor-pointer data-[hover=true]:!bg-c3',
  cursor: '!min-w-9 !w-9 !h-9 !rounded-lg !bg-action !border-2 !border-c3 !text-selected !font-medium !shadow-none !cursor-pointer',
  prev: '!min-w-9 !w-9 !h-9 !rounded-lg !bg-c2 !border-2 !border-c3 !text-c6 !cursor-pointer data-[disabled=true]:!opacity-40 data-[disabled=true]:!cursor-default',
  next: '!min-w-9 !w-9 !h-9 !rounded-lg !bg-c2 !border-2 !border-c3 !text-c6 !cursor-pointer data-[disabled=true]:!opacity-40 data-[disabled=true]:!cursor-default',
};

// Animation variants
const fadeIn: Variants = {
  hidden: { opacity: 0, y: 6 },
  visible: (index: number) => ({
    opacity: 1,
    y: 0,
    transition: { duration: 0.6, delay: index * 0.1 },
  }),
};

// Map resource types to their fetcher functions
const FETCHER_MAP: Record<string, () => Promise<any[]>> = {
  'recit_scientifique': Items.getRecitsScientifiquesCards,
  'recit_techno_industriel': Items.getRecitsTechnoCards,
  'recit_citoyen': Items.getRecitsCitoyensCards,
  'recit_mediatique': Items.getRecitsMediatiquesCards,
  'recit_artistique': Items.getRecitsArtistiquesCards,
};

// Genre type
interface Genre {
  id: string | number;
  name: string;
  count: number;
  items: any[];
}

const genrePillClass = (active: boolean) =>
  `${outlineButtonCompactClass} !h-auto !min-h-9 whitespace-normal text-left ${
    active ? '!bg-action !text-selected !border-c3 font-medium' : ''
  }`;

export const RecitsByType: React.FC = () => {
    const location = useLocation();
    const [recits, setRecits] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [genres, setGenres] = useState<Genre[]>([]);
    const [selectedGenreId, setSelectedGenreId] = useState<string | null>(null);
    const [currentPage, setCurrentPage] = useState(1);
    
    // Get config from RESOURCE_TYPES using collection URL
    const config = getResourceConfigByCollectionUrl(location.pathname);
    const fetcher = config ? FETCHER_MAP[config.type] : null;

    // Reset page and data when route changes
    useEffect(() => {
        setCurrentPage(1);
        setSelectedGenreId(null);
        setRecits([]);
        setGenres([]);
    }, [location.pathname]);

    useEffect(() => {
        const loadData = async () => {
            if (!config || !fetcher) return;
            
            setLoading(true);
            setRecits([]);
            try {
                const data = await fetcher();
                setRecits(data);
            } catch (error) {
                console.error(`Failed to load data for ${config.label}`, error);
                setRecits([]);
            } finally {
                setLoading(false);
            }
        };
        
        loadData();
    }, [location.pathname]);

    useEffect(() => {
        if (!loading && recits.length > 0) {
          const genreMap: { [key: string]: Genre } = {};
    
          recits.forEach((item) => {
            if (!item.genres || !Array.isArray(item.genres)) return;
    
            item.genres.forEach((genreItem: any) => {
                const genreId = String(genreItem.id);
                const genreName = genreItem.label || genreItem.name; // Fallback to name if label missing
                
                if (!genreMap[genreId]) {
                    genreMap[genreId] = { 
                        id: genreItem.id,
                        name: genreName, 
                        count: 0, 
                        items: [] 
                    };
                }
                
                // Avoid duplicates
                if (!genreMap[genreId].items.some(i => i.id === item.id)) {
                    genreMap[genreId].items.push(item);
                    genreMap[genreId].count++;
                }
            });
          });
    
          const formattedGenres = Object.values(genreMap)
            .sort((a, b) => b.count - a.count);
    
          setGenres(formattedGenres);
        } else if (recits.length === 0) {
            setGenres([]);
        }
      }, [recits, loading]);

    const selectedGenre = useMemo(
        () => (selectedGenreId ? genres.find((g) => String(g.id) === selectedGenreId) : null),
        [genres, selectedGenreId],
    );

    const filteredRecits = useMemo(() => {
        if (!selectedGenreId) return recits;
        const genre = genres.find((g) => String(g.id) === selectedGenreId);
        return genre?.items ?? [];
    }, [recits, genres, selectedGenreId]);

    const totalPages = Math.ceil(filteredRecits.length / ITEMS_PER_PAGE);
    const paginatedRecits = useMemo(() => {
        const start = (currentPage - 1) * ITEMS_PER_PAGE;
        return filteredRecits.slice(start, start + ITEMS_PER_PAGE);
    }, [filteredRecits, currentPage]);

    const handleGenreSelect = (genreId: string | null) => {
        setSelectedGenreId(genreId);
    };

    useEffect(() => {
        const maxPage = Math.max(1, Math.ceil(filteredRecits.length / ITEMS_PER_PAGE));
        if (currentPage > maxPage) setCurrentPage(maxPage);
    }, [filteredRecits.length, currentPage]);

    // Les 6 récits les plus récents (triés par date desc)
    const recentRecits = useMemo(() => {
        return [...recits]
            .sort((a, b) => (parseInt(b.date) || 0) - (parseInt(a.date) || 0))
            .slice(0, 6);
    }, [recits]);

    const handlePageChange = (page: number) => {
        setCurrentPage(page);
    };

    if (!config) {
        return (
            <Layouts className='col-span-10 flex flex-col items-center justify-center min-h-[50vh]'>
                <p className="text-c4">Type de récit non trouvé.</p>
            </Layouts>
        );
    }

    const Icon = config.icon;

    return (
        <Layouts className='col-span-10 flex flex-col gap-24'>
             {/* Header section */}
            <div className='pt-24 justify-center flex items-center flex-col gap-5 relative'>
                <div className='gap-2.5 justify-between flex items-center flex-col'>
                    {/* Icon with custom color */}
                    {Icon && <Icon size={40} style={{ color: config.color }} />}

                    {/* Title and description */}
                    <h1 className='z-[12] text-6xl text-c6 font-medium flex text-center flex-col items-center max-w-[850px] leading-tight'>
                        {config.collectionLabel || config.label}
                    </h1>
                    <p className='text-c5 text-base z-[12] text-center max-w-[600px]'>
                        Découvrez les {recits.length} éléments dans cette collection.
                    </p>

                    {/* Background ellipse */}
                    <motion.div
                        className='top-[-50px] absolute z-[-1]'
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        transition={{ duration: 0.8, ease: 'easeIn' }}
                    >
                        <div className='opacity-20 dark:opacity-30'>
                            <BackgroundEllipse />
                        </div>
                    </motion.div>
                </div>
            </div>

            {/* Derniers ajoutés */}
            {!loading && recentRecits.length > 0 && (
                <div className="w-full">
                    <FullCarrousel
                        title="Derniers ajoutés"
                        data={recentRecits}
                        perPage={4}
                        perMove={1}
                        renderSlide={(recit, index) => (
                            <ResourceCard item={recit} key={recit.id || index} />
                        )}
                    />
                </div>
            )}

            <section className='flex flex-col gap-5 pb-24'>
                {!loading && recits.length > 0 && (
                    <div className='flex flex-col gap-3'>
                        <div className='flex gap-1 items-center'>
                            <h2 className='text-xl text-c6 font-semibold'>Tous les récits - </h2>
                            <p className='text-c4 text-sm'>
                                {filteredRecits.length} {filteredRecits.length === 1 ? 'récit' : 'récits'}
                                {selectedGenre ? ` · ${selectedGenre.name}` : ''}
                            </p>
                        </div>

                        {genres.length > 0 && (
                            <div className='flex flex-wrap gap-2' role='group' aria-label='Filtrer par genre'>
                                <button
                                    type='button'
                                    className={genrePillClass(!selectedGenreId)}
                                    onMouseDown={(e) => e.preventDefault()}
                                    onClick={() => handleGenreSelect(null)}
                                >
                                    Tous les genres
                                </button>
                                {genres.map((genre) => {
                                    const id = String(genre.id);
                                    const active = selectedGenreId === id;
                                    return (
                                        <button
                                            key={id}
                                            type='button'
                                            className={genrePillClass(active)}
                                            onMouseDown={(e) => e.preventDefault()}
                                            onClick={() => handleGenreSelect(id)}
                                        >
                                            {genre.name}
                                            <span className={active ? 'text-selected/80' : 'text-c5'}>
                                                {' '}({genre.count})
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                )}

                <div className='grid grid-cols-4 grid-rows-auto gap-5'>
                    {loading
                        ? Array.from({ length: ITEMS_PER_PAGE }).map((_, index) => (
                            <div key={index} className="h-full">
                                <ResourceCardSkeleton />
                            </div>
                        ))
                        : paginatedRecits.map((recit, index) => (
                            <motion.div
                                initial='hidden'
                                animate='visible'
                                variants={fadeIn}
                                key={recit.id || index}
                                custom={index}
                            >
                                <ResourceCard item={recit} />
                            </motion.div>
                        ))}
                </div>

                {!loading && filteredRecits.length > ITEMS_PER_PAGE && (
                    <div className='flex justify-center pt-1'>
                        <Pagination
                            total={totalPages}
                            page={currentPage}
                            onChange={handlePageChange}
                            showControls
                            radius='lg'
                            classNames={paginationClassNames}
                        />
                    </div>
                )}

                {!loading && filteredRecits.length === 0 && recits.length > 0 && selectedGenreId && (
                    <div className='flex flex-col items-center justify-center py-12 gap-4'>
                        <p className='text-c5 text-base'>Aucun récit pour ce genre.</p>
                        <button
                            type='button'
                            className={outlineButtonCompactClass}
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => handleGenreSelect(null)}
                        >
                            Tous les genres
                        </button>
                    </div>
                )}

                {!loading && recits.length === 0 && (
                    <div className='flex flex-col items-center justify-center py-12 gap-2.5 text-center'>
                        <h3 className='text-2xl font-medium text-c6'>Aucun récit trouvé</h3>
                        <p className='text-base text-c4'>Il n'y a pas encore d'éléments dans cette collection.</p>
                    </div>
                )}
            </section>
        </Layouts>
    );
};