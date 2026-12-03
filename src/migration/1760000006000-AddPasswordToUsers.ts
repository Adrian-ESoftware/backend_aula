import { MigrationInterface, QueryRunner, TableColumn } from 'typeorm';

export class AddPasswordToUsers1760000006000 implements MigrationInterface {
  name = 'AddPasswordToUsers1760000006000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (!(await queryRunner.hasTable('users'))) return;

    const hasPassword = await queryRunner.hasColumn('users', 'password');
    if (!hasPassword) {
      await queryRunner.addColumn(
        'users',
        new TableColumn({
          name: 'password',
          type: 'varchar',
          length: '255',
          isNullable: false,
        }),
      );
    }

    await queryRunner.query('ALTER TABLE users MODIFY COLUMN password VARCHAR(255) NOT NULL AFTER email');
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (!(await queryRunner.hasTable('users'))) return;

    const hasPassword = await queryRunner.hasColumn('users', 'password');
    if (hasPassword) {
      await queryRunner.dropColumn('users', 'password');
    }
  }
}
