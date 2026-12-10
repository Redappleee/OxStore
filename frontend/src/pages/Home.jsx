import { Link } from 'react-router-dom';
import { useEffect, useState } from 'react';
import api from '../api';
import ProductCard from '../components/ProductCard';
import './Home.css';

export default function Home() {
  const [products, setProducts] = useState([]);
  const [status, setStatus] = useState('loading');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setStatus('loading');
    api.get('/products', { params: { limit: 4, sort: 'newest' }, signal: controller.signal })
      .then(({ data }) => { setProducts(data.products); setStatus('ready'); })
      .catch(() => { if (!controller.signal.aborted) setStatus('error'); });
    return () => controller.abort();
  }, [attempt]);
  return <main className="storefront editorial-home">
    <section className="editorial-hero" aria-labelledby="hero-title">
      <div className="editorial-copy">
        <p className="editorial-kicker">Modern essentials</p>
        <h1 id="hero-title">The everyday <em>collection.</em></h1>
        <Link className="editorial-cta" to="/shop">Shop the collection <span aria-hidden="true">↗</span></Link>
      </div>
      <div className="editorial-stage" aria-hidden="true">
        <div className="editorial-poster">
          <div className="editorial-photo">
            <img alt="" fetchPriority="high" src="https://images.unsplash.com/photo-1529139574466-a303027c1d8b?auto=format&fit=crop&w=1200&q=85"/>
          </div>
          <span className="editorial-mark">OX</span>
        </div>
      </div>
    </section>
    <nav className="collection-links" aria-label="Shop by collection">
      {['Women', 'Men', 'Unisex'].map(label => (
        <Link key={label} to={`/shop?gender=${label.toLowerCase()}`}>{label}<span aria-hidden="true">↗</span></Link>
      ))}
    </nav>
    <section className="section" aria-labelledby="arrivals">
      <div className="section-title"><h2 id="arrivals">New arrivals</h2><Link to="/shop">View all →</Link></div>
      {status === 'ready' && products.length > 0 ? <div className="grid">{products.map(p => <ProductCard key={p._id} product={p}/>)}</div> :
        <div className="catalog-status" role="status">{status === 'loading' ? 'Loading the collection…' : status === 'ready' ? 'New pieces will appear here as they arrive.' :
          <><p>We couldn’t load the collection.</p><button className="button" onClick={() => setAttempt(n => n + 1)}>Try again</button></>}</div>}
    </section>
  </main>;
}
