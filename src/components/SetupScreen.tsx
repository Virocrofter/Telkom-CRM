export default function SetupScreen() {
  return (
    <div className="center-screen">
      <div className="panel">
        <h2>Supabase not connected yet</h2>
        <p className="muted-text">
          The app needs your Supabase project URL and anon (public) key before it can start.
        </p>
        <ol>
          <li>
            Copy <code>.env.example</code> to <code>.env.local</code>:
            <br />
            <code>cp .env.example .env.local</code>
          </li>
          <li>
            In Supabase, open <strong>Project Settings → API</strong> (or{' '}
            <strong>Connect → API Keys</strong>) and copy:
            <ul>
              <li><strong>Project URL</strong> → <code>VITE_SUPABASE_URL</code></li>
              <li><strong>anon public</strong> key → <code>VITE_SUPABASE_ANON_KEY</code></li>
            </ul>
          </li>
          <li>Save <code>.env.local</code> and restart the dev server (<code>npm run dev</code>).</li>
        </ol>
        <p className="muted-text">
          Never put a service_role key here — the browser only ever uses the anon key.
        </p>
      </div>
    </div>
  );
}
