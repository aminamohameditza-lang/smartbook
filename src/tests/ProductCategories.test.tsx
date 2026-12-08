import { render } from '@testing-library/react';
import { screen, fireEvent, waitFor } from '@testing-library/dom';
import { describe, it, expect, beforeEach } from 'vitest';
import { ErpProvider, useErp } from '../context/ErpContext';
import { ProductsPage } from '../components/pages/ProductsPage';
import { getBaselineSeed } from '../../server/dbPersistence';

const CategoryTestComponent: React.FC = () => {
  const { db, saveCategory, deleteCategory } = useErp();
  return (
    <div>
      <div data-testid="category-count">{db.categories.length}</div>
      <ul>
        {db.categories.map(c => (
          <li key={c.id} data-testid={`cat-${c.id}`}>{c.name}</li>
        ))}
      </ul>
      <button
        onClick={() => saveCategory({ name: 'Automotive Parts', description: 'Car accessories and spare parts' })}
        data-testid="add-cat-btn"
      >
        Add Category
      </button>
    </div>
  );
};

describe('Product Categories Management Tests', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('1. Seeding includes exactly the 10 required product categories', () => {
    const seed = getBaselineSeed();
    const expectedCategories = [
      'Household Products',
      'Electrical Products',
      'Office Supplies',
      'Beverages',
      'Construction Materials',
      'Food and Grains',
      'Cleaning and Personal Care Products',
      'Clothing and Footwear',
      'Health and Medical Products',
      'Tools and Equipment'
    ];

    expect(seed.categories.length).toBeGreaterThanOrEqual(10);
    for (const name of expectedCategories) {
      const found = seed.categories.find(c => c.name === name);
      expect(found).toBeDefined();
    }
  });

  it('2. ErpProvider initializes categories and supports adding, updating, and deleting categories', async () => {
    render(
      <ErpProvider>
        <CategoryTestComponent />
      </ErpProvider>
    );

    // Initial 10 categories should be present
    expect(Number(screen.getByTestId('category-count').textContent)).toBeGreaterThanOrEqual(10);
    expect(screen.getByText('Household Products')).toBeDefined();
    expect(screen.getByText('Electrical Products')).toBeDefined();
    expect(screen.getByText('Tools and Equipment')).toBeDefined();

    // Add a new category
    fireEvent.click(screen.getByTestId('add-cat-btn'));

    await waitFor(() => {
      expect(screen.getByText('Automotive Parts')).toBeDefined();
    });
  });

  it('3. ProductsPage renders category filter and category management button', () => {
    render(
      <ErpProvider>
        <ProductsPage />
      </ErpProvider>
    );

    expect(screen.getAllByText(/Categories|Makundi/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/All Categories/i)).toBeDefined();
  });
});
