import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import MenuPopup, { MenuGroup, MenuItem } from '../ui/MenuPopup';
import { activeTheme, setTheme } from '../../styles/theme';
import { GearIcon } from '../ui/icons';
import { isAdmin } from '../../config/roles';

/** Turn a stored username into something worth showing on screen. */
function displayName(user) {
  const name = user?.username;
  if (!name) return 'Staff';

  const cashier = name.match(/^cash?er\s*(\d*)$/i);
  if (cashier) return cashier[1] ? `Cashier ${cashier[1]}` : 'Cashier';

  const numbered = name.match(/^([a-z]+?)(\d+)$/i);
  if (numbered) {
    const word = numbered[1];
    return `${word.charAt(0).toUpperCase()}${word.slice(1)} ${numbered[2]}`;
  }
  return name.charAt(0).toUpperCase() + name.slice(1);
}

export default function SettingsDropdown({
  user,
  onLogout,
  onAddCategory,
  onDeleteCategory,
  onAddMenu,
  onEditMenu,
  onDeleteMenu,
  itemView = false,
  onItemView,
  categoryView = false,
  onCategoryView,
}) {
  const [openGroup, setOpenGroup] = useState(null);
  const [theme, setThemeState] = useState(() => activeTheme());
  const admin = isAdmin(user);
  const navigate = useNavigate();
  const openManagement = () => navigate('/billing/management');
  // The menu dialogs live on the billing page; elsewhere their items are hidden.
  const canEditMenu = admin && Boolean(onAddCategory);

  const toggle = (name) => setOpenGroup((current) => (current === name ? null : name));

  const pickTheme = (next) => setThemeState(setTheme(next));

  return (
    <MenuPopup trigger={<GearIcon />} label="Settings" align="left">
      {(close) => {
        const run = (action) => () => { close(); action?.(); };

        return (
          <>
            <button
              type="button"
              role="menuitem"
              className="menu-user"
              onClick={run(openManagement)}
            >
              <span>
                <span className="menu-user-name">{displayName(user)}</span>
                <span className="menu-user-role">{user?.role || 'staff'}</span>
              </span>
              <svg className="menu-user-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <polyline points="9 6 15 12 9 18" />
              </svg>
            </button>

            <div className="menu-divider" />

            {canEditMenu && (
              <>
                <MenuGroup
                  label="Categories"
                  open={openGroup === 'category'}
                  onToggle={() => toggle('category')}
                >
                  <MenuItem onClick={run(onAddCategory)}>Add category</MenuItem>
                  {onCategoryView && (
                    <MenuItem
                      onClick={run(onCategoryView)}
                      className={categoryView ? 'is-active' : ''}
                    >
                      Category view
                    </MenuItem>
                  )}
                  <MenuItem onClick={run(onDeleteCategory)} danger>Delete category</MenuItem>
                </MenuGroup>

                <MenuGroup
                  label="Menu items"
                  open={openGroup === 'menu'}
                  onToggle={() => toggle('menu')}
                >
                  <MenuItem onClick={run(onAddMenu)}>Add item</MenuItem>
                  <MenuItem onClick={run(onEditMenu)}>Edit item</MenuItem>
                  {onItemView && (
                    <MenuItem
                      onClick={run(onItemView)}
                      className={itemView ? 'is-active' : ''}
                    >
                      Item view
                    </MenuItem>
                  )}
                  <MenuItem onClick={run(onDeleteMenu)} danger>Delete item</MenuItem>
                </MenuGroup>

                <div className="menu-divider" />
              </>
            )}

            <MenuGroup
              label="Theme"
              open={openGroup === 'theme'}
              onToggle={() => toggle('theme')}
            >
              <MenuItem
                onClick={() => { pickTheme('light'); }}
                className={theme === 'light' ? 'is-active' : ''}
              >
                Light
              </MenuItem>
              <MenuItem
                onClick={() => { pickTheme('dark'); }}
                className={theme === 'dark' ? 'is-active' : ''}
              >
                Dark
              </MenuItem>
              <MenuItem
                onClick={() => { pickTheme('system'); }}
                className={theme === 'system' ? 'is-active' : ''}
              >
                System default
              </MenuItem>
            </MenuGroup>

            <div className="menu-divider" />

            <MenuItem onClick={run(onLogout)} danger>Log out</MenuItem>
          </>
        );
      }}
    </MenuPopup>
  );
}
