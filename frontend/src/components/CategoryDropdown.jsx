import { useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import './CategoryDropdown.css';

const categories = [
  ['All collections', '/shop'],
  ['Women', '/shop?gender=women'],
  ['Men', '/shop?gender=men'],
  ['Unisex', '/shop?gender=unisex'],
  ['Outerwear', '/shop?category=Outerwear'],
  ['Accessories', '/shop?category=Accessories'],
];

export default function CategoryDropdown() {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const root = useRef(null);
  const trigger = useRef(null);
  const { key, pathname, search } = useLocation();

  useEffect(() => { setOpen(false); }, [key]);

  useEffect(() => {
    if (!open) return;
    function dismissOutside(event) {
      if (!root.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener('pointerdown', dismissOutside);
    return () => document.removeEventListener('pointerdown', dismissOutside);
  }, [open]);

  function handleKeyDown(event) {
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      setOpen(false);
      trigger.current?.focus();
    }
  }

  return (
    <div className="category-dropdown" ref={root} onKeyDown={handleKeyDown}
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}>
      <button type="button" className="category-trigger" ref={trigger}
        aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(value => !value)}>
        Categories <span className="category-chevron" aria-hidden="true"/>
      </button>
      <div className="category-panel" id={panelId} hidden={!open}>
        <ul className="category-list">
          {categories.map(([label, path], index) => (
            <li key={path} style={{ '--category-index': index }}>
              <Link to={path} aria-current={pathname + search === path ? 'page' : undefined}
                onClick={() => setOpen(false)}>
                {label}<span className="category-arrow" aria-hidden="true">↗</span>
              </Link>
            </li>
          ))}
        </ul>
        <Link className="category-feature" to="/shop?sort=newest" onClick={() => setOpen(false)}>
          <img alt="" src="https://images.unsplash.com/photo-1529139574466-a303027c1d8b?auto=format&fit=crop&w=640&q=82" loading="lazy"/>
          <span>New arrivals <span className="category-arrow" aria-hidden="true">↗</span></span>
        </Link>
      </div>
    </div>
  );
}
