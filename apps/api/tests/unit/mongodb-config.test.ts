import { describe, expect, it } from 'vitest';
import { mongoDbName } from '../../src/config/mongodb.js';

describe('mongo database selection', () => {
  it('uses the database named in the URI (tests must land in *_test)', () => {
    expect(mongoDbName('mongodb://u:p@localhost:27017/bookyourshow_test?authSource=admin')).toBe('bookyourshow_test');
    expect(mongoDbName('mongodb+srv://u:p@cluster0.example.net/bys_prod?retryWrites=true')).toBe('bys_prod');
  });

  it('falls back to bookyourshow when the URI names no database', () => {
    expect(mongoDbName('mongodb://localhost:27017')).toBe('bookyourshow');
    expect(mongoDbName('mongodb://localhost:27017/')).toBe('bookyourshow');
  });
});
