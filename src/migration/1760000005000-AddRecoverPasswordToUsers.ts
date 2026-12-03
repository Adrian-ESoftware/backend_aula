import { MigrationInterface, QueryRunner, TableColumn } from 'typeorm';

export class AddRecoverPasswordToUsers1760000005000 implements MigrationInterface {
  name = 'AddRecoverPasswordToUsers1760000005000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (!(await queryRunner.hasTable('users'))) return;

    const hasRecoverPassword = await queryRunner.hasColumn('users', 'recoverPassword');
    if (!hasRecoverPassword) {
      await queryRunner.addColumn(
        'users',
        new TableColumn({
          name: 'recoverPassword',
          type: 'varchar',
          length: '255',
          isUnique: true,
          isNullable: true,
        }),
      );
    }

    await queryRunner.query(
      'ALTER TABLE users MODIFY COLUMN recoverPassword VARCHAR(255) NULL AFTER password',
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (!(await queryRunner.hasTable('users'))) return;

    const hasRecoverPassword = await queryRunner.hasColumn('users', 'recoverPassword');
    if (hasRecoverPassword) {
      await queryRunner.dropColumn('users', 'recoverPassword');
    }
  }
}
