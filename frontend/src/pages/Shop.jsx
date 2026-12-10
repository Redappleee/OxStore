import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import api from '../api';
import ProductCard from '../components/ProductCard';

export default function Shop() {
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState({products:[], pages:0});
  const [status, setStatus] = useState('loading');
  const [retry, setRetry] = useState(0);
  const query = params.toString();
  const page = Math.max(1, Number(params.get('page')) || 1);
  useEffect(() => {
    const controller = new AbortController();
    setStatus('loading');
    api.get('/products', {params:new URLSearchParams(query),signal:controller.signal})
      .then(({data}) => {setData(data);setStatus('ready');})
      .catch(() => {if (!controller.signal.aborted) setStatus('error');});
    return () => controller.abort();
  }, [query,retry]);
  function change(key,value) {
    const next = new URLSearchParams(params);
    if (key !== 'page') next.delete('page');
    if(value) next.set(key,value); else next.delete(key);
    setParams(next,{replace:key==='q'});
  }
  return <main className="section storefront">
    <div className="shop-head"><h1>The collection</h1>{status==='ready' && <p>{data.total} pieces</p>}</div>
    <div className="filters">
      <label>Search<input type="search" value={params.get('q')||''} onChange={e=>change('q',e.target.value)} placeholder="Search by name"/></label>
      <label>Collection<select value={params.get('gender')||''} onChange={e=>change('gender',e.target.value)}><option value="">All collections</option><option value="women">Women</option><option value="men">Men</option><option value="unisex">Unisex</option></select></label>
      <label>Sort by<select value={params.get('sort')||'newest'} onChange={e=>change('sort',e.target.value)}><option value="newest">Newest first</option><option value="price_asc">Price: low to high</option><option value="price_desc">Price: high to low</option><option value="rating">Top rated</option></select></label>
    </div>
    {status==='ready' && data.products.length>0 ? <div className="grid">{data.products.map(p=><ProductCard key={p._id} product={p}/>)}</div> :
      <div className="catalog-status" role="status">{status==='loading'?'Loading pieces…':status==='error'?<><p>We couldn’t load these pieces.</p><button onClick={()=>setRetry(n=>n+1)}>Try again</button></>:<><p>No pieces match this selection.</p><button onClick={()=>setParams({})}>Clear filters</button></>}</div>}
    {status==='ready' && data.pages>1 && <div className="pagination" aria-label="Collection pages"><button disabled={page<=1} onClick={()=>change('page',page-1)}>Previous</button> Page {page} of {data.pages} <button disabled={page>=data.pages} onClick={()=>change('page',page+1)}>Next</button></div>}
  </main>;
}
