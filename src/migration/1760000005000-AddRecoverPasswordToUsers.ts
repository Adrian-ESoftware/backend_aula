import { MigrationInterface, QueryRunner, TableColumn } from 'typeorm';

export class AddRecoverPasswordToUsers1760000005000 implements MigrationInterface {
  name = 'AddRecoverPasswordToUsers1760000005000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (!(await queryRunner.hasTable('users'))) return;

    const hasRecoverPassword = await queryRunner.hasColumn('users', 'recover_password');
    if (!hasRecoverPassword) {
      await queryRunner.addColumn(
        'users',
        new TableColumn({
          name: 'recover_password',
          type: 'varchar',
          length: '255',
          isNullable: true,
        }),
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (!(await queryRunner.hasTable('users'))) return;

    const hasRecoverPassword = await queryRunner.hasColumn('users', 'recover_password');
    if (hasRecoverPassword) {
      await queryRunner.dropColumn('users', 'recover_password');
    }
  }
}
