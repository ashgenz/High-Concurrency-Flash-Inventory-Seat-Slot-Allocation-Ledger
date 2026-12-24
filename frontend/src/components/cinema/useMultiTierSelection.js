import { useState, useMemo, useCallback } from 'react';

export function useMultiTierSelection(tiers = [], initialSelectedIds = []) {
  const [selectedTierIds, setSelectedTierIds] = useState(() =>
    Array.isArray(initialSelectedIds) ? initialSelectedIds : []
  );

  const toggleTier = useCallback((tierId) => {
    setSelectedTierIds((prev) =>
      prev.includes(tierId)
        ? prev.filter((id) => id !== tierId)
        : [...prev, tierId]
    );
  }, []);

  const clearTiers = useCallback(() => {
    setSelectedTierIds([]);
  }, []);

  const selectedTiers = useMemo(
    () => tiers.filter((t) => selectedTierIds.includes(t.id)),
    [tiers, selectedTierIds]
  );

  const isTierSelected = useCallback(
    (tierId) => selectedTierIds.includes(tierId),
    [selectedTierIds]
  );

  return {
    selectedTierIds,
    selectedTiers,
    toggleTier,
    clearTiers,
    isTierSelected,
  };
}
