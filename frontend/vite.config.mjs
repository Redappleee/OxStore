import {defineConfig, loadEnv} from 'vite';
export default defineConfig(({mode}) => {
  const env = {...loadEnv(mode,process.cwd(),''), ...process.env};
  const publicKeys = ['REACT_APP_API_URL','REACT_APP_STRIPE_PUBLISHABLE_KEY','REACT_APP_RAZORPAY_KEY_ID','REACT_APP_NEXTPAY_URL'];
  return {
    define: Object.fromEntries(publicKeys.map(key => ['process.env.'+key, JSON.stringify(env[key] || '')])),
    esbuild:{jsx:'automatic',tsconfigRaw:{compilerOptions:{jsx:'react-jsx'}}},
    css:{postcss:{plugins:[]}},
    server:{port:Number(env.PORT || 4000), host:env.HOST || '127.0.0.1'},
    build:{outDir:'build'}
  };
});
