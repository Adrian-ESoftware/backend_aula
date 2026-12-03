import { MigrationInterface, QueryRunner, TableColumn } from 'typeorm';

export class AddSlugToProducts1760000007000 implements MigrationInterface {
  name = 'AddSlugToProducts1760000007000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (!(await queryRunner.hasTable('products'))) return;

    const hasSlug = await queryRunner.hasColumn('products', 'slug');
    if (!hasSlug) {
      await queryRunner.addColumn(
        'products',
        new TableColumn({
          name: 'slug',
          type: 'varchar',
          length: '255',
          isUnique: true,
          isNullable: false,
        }),
      );
    }

    await queryRunner.query('ALTER TABLE products MODIFY COLUMN slug VARCHAR(255) NOT NULL AFTER name');
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (!(await queryRunner.hasTable('products'))) return;

    const hasSlug = await queryRunner.hasColumn('products', 'slug');
    if (hasSlug) {
      await queryRunner.dropColumn('products', 'slug');
    }
  }
}
