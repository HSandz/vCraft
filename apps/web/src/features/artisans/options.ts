import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../../lib/api';

export function useArtisanOptions(enabled: boolean) {
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(text.trim()), 180);
    return () => window.clearTimeout(timer);
  }, [text]);
  const query = useQuery({
    queryKey: ['artisan-options', search],
    enabled,
    queryFn: ({ signal }) =>
      apiFetch<{ slug: string; name: string }[]>(
        `/api/artisans/options?q=${encodeURIComponent(search)}`,
        { signal },
      ),
  });
  const options = (query.data ?? []).map(({ slug, name }) => ({ value: slug, label: name }));
  return { ...query, options, setText };
}
