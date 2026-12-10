import { Link } from 'react-router-dom';
import { useWishlist } from '../context/WishlistContext';
import { inr } from '../fmt';
import './ProductCard.css';

const supportsTilt = '(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)';

function tiltCard(event) {
  if (event.pointerType !== 'mouse' || !window.matchMedia(supportsTilt).matches) return;
  const card = event.currentTarget;
  const bounds = card.getBoundingClientRect();
  const x = (event.clientX - bounds.left) / bounds.width - .5;
  const y = (event.clientY - bounds.top) / bounds.height - .5;
  card.style.setProperty('--card-tilt-x', `${-y * 9}deg`);
  card.style.setProperty('--card-tilt-y', `${x * 9}deg`);
}

function resetTilt(event) {
  event.currentTarget.style.removeProperty('--card-tilt-x');
  event.currentTarget.style.removeProperty('--card-tilt-y');
}

export default function ProductCard({ product }) {
  const { wishlist, toggle } = useWishlist();
  const saved = wishlist?.products?.some(p => (p?._id || p) === product._id) || false;
  const photo = product.images?.[0]?.url;
  return <article className="product-card premium-card"
    onPointerMove={tiltCard} onPointerLeave={resetTilt} onPointerCancel={resetTilt}>
    <div className="premium-card-surface">
      <button type="button" className="heart" onClick={() => toggle(product._id)}
        aria-label={saved ? `Remove ${product.name} from saved items` : `Save ${product.name}`}
        aria-pressed={saved}>{saved ? '♥' : '♡'}</button>
      <Link to={`/product/${product._id}`}>
        <div className="premium-card-image">
          {photo ? <img src={photo} alt={product.name} loading="lazy"/> :
            <span aria-hidden="true">OX</span>}
        </div>
        <div className="card-copy">
          <p>{product.category}</p>
          <h3>{product.name}</h3>
          <strong>{inr(product.price)}</strong>
          {product.compareAtPrice > product.price && <del>{inr(product.compareAtPrice)}</del>}
        </div>
      </Link>
    </div>
  </article>;
}
