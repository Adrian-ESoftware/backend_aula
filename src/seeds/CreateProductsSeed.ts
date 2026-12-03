import slugify from 'slugify';
import { DataSource } from 'typeorm';
import { AppDataSource } from '../data-source';
import { Product } from '../entity/Product';
import { ProductCategory } from '../entity/ProductCategory';
import { ProductSituation } from '../entity/ProductSituation';

export class CreateProductsSeed {
  private dataSource: DataSource;

  constructor(dataSource: DataSource = AppDataSource) {
    this.dataSource = dataSource;
  }

  public async run(dataSource: DataSource = this.dataSource): Promise<void> {
    const productRepository = dataSource.getRepository(Product);
    const count = await productRepository.count();

    if (count > 0) {
      console.log('Tabela products já possui registros. Nenhuma seed foi inserida.');
      return;
    }

    const categoryRepository = dataSource.getRepository(ProductCategory);
    const situationRepository = dataSource.getRepository(ProductSituation);

    const category = await categoryRepository.findOne({ where: { id: 1 } });
    const situation = await situationRepository.findOne({ where: { id: 1 } });

    if (!category || !situation) {
      console.warn(
        'Categoria ou situação de produto inicial (id: 1) não encontrada. Nenhuma seed de produtos foi inserida.',
      );
      return;
    }

    const initialProducts = [
      {
        name: 'Nintendo Shop',
        description: 'Cartão presente Nintendo eShop.',
        price: 150.0,
      },
      {
        name: 'Teclado Mecânico RGB',
        description: 'Teclado mecânico para jogos e programação.',
        price: 349.9,
      },
      {
        name: 'Mouse Gamer Sem Fio',
        description: 'Mouse ergonômico de alta precisão.',
        price: 229.9,
      },
    ];

    const entities = initialProducts.map((item) =>
      productRepository.create({
        name: item.name,
        slug: slugify(item.name, { lower: true }),
        description: item.description,
        price: item.price,
        productCategoryId: category.id,
        productCategory: category,
        productSituationId: situation.id,
        productSituation: situation,
      }),
    );

    await productRepository.save(entities);
    console.log('Produtos iniciais cadastrados com sucesso.');
  }

  public async execute(): Promise<void> {
    return this.run(this.dataSource);
  }
}

export default CreateProductsSeed;
