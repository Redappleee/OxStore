import { Link } from 'react-router-dom';
import CategoryDropdown from './CategoryDropdown';
import SearchBar from './SearchBar';
import AnnouncementBanner from './AnnouncementBanner';
import { useCart } from '../context/CartContext';

function ProfileIcon({ user }) {
  const initials = (user?.name || '?').split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
  const hue = [...(user?.name || '')].reduce((a, c) => a + c.charCodeAt(0), 0) % 360;
  return user?.avatar ? (
    <img
      src={user.avatar}
      alt={user.name || 'Profile'}
      title={user.name || 'Profile'}
      referrerPolicy="no-referrer"
      className="nav-avatar-img"
    />
  ) : (
    <div
      title={user?.name || 'Profile'}
      style={{
        width: 32, height: 32, borderRadius: '50%',
        background: `hsl(${hue},38%,52%)`, color: '#fff',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontWeight: 600, fontSize: 11, letterSpacing: '0.5px', userSelect: 'none'
      }}
    >
      {initials}
    </div>
  );
}

export default function Navbar({ user }) {
  const { cart } = useCart();

  return (
    <>
      <AnnouncementBanner />
      <header className="luxury-header">
        <Link className="brand" to="/">
          OXSTORE<span>®</span>
        </Link>

        <SearchBar />

        <nav className="luxury-nav">
          <Link to="/shop" className="nav-item-link">Shop</Link>

          <CategoryDropdown />

          {/* Bag link with luxury badge counter */}
          <Link to="/cart" className="nav-item-link bag-link">
            Bag <b className="bag-badge">{cart?.items?.length || 0}</b>
          </Link>

          {user ? (
            <>
              <Link to="/profile" aria-label="Profile" className="nav-avatar-link">
                <ProfileIcon user={user} />
              </Link>
              {user.role === 'admin' && (
                <Link to="/admin" className="nav-item-link studio-link">Studio</Link>
              )}
            </>
          ) : (
            <Link to="/login" className="nav-item-link signin-link">Sign in</Link>
          )}
        </nav>
      </header>
    </>
  );
}
