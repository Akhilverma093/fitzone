import { useCallback, useEffect, useState } from 'react';
import { planService } from '../services/planService';
import { formatPlanForDisplay, sortPlansForShowcase } from '../utils/formatters';

export function useActivePlans() {
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchPlans = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const rawPlans = await planService.getPlans();
      const formatted = sortPlansForShowcase(rawPlans).map(formatPlanForDisplay);
      setPlans(formatted);
    } catch (err) {
      setError(err?.normalizedMessage || 'Unable to load membership plans.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchPlans();
  }, [fetchPlans]);

  return {
    plans,
    loading,
    error,
    refetch: fetchPlans,
  };
}
