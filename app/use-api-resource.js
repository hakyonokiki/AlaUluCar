import { useEffect, useState } from 'react';

export function useApiResource(api, endpoint, revision) {
  const [state, setState] = useState(null);
  useEffect(() => {
    if (!endpoint) return;
    const abort = new AbortController();
    api(endpoint, undefined, abort.signal).then(
      data => setState({ api, endpoint, revision, data }),
      error => { if (!abort.signal.aborted) setState({ api, endpoint, revision, error: error.message }); }
    );
    return () => abort.abort();
  }, [api, endpoint, revision]);
  const current = state?.api === api && state?.endpoint === endpoint;
  return { ...(current ? state : null), loading: Boolean(endpoint && (!current || state.revision !== revision)), get: api };
}
