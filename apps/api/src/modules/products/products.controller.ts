import { Controller, Get, NotFoundException, Param, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { ProductsService } from './products.service';

@ApiTags('products')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.OWNER, Role.ADMIN, Role.PACKER)
@Controller('products')
export class ProductsController {
  constructor(private products: ProductsService) {}

  @Get()
  list(
    @Query('category') category?: string,
    @Query('search') search?: string,
    @Query('inStock') inStock?: string,
  ) {
    return this.products.listAvailable({
      category,
      search,
      inStock: inStock === undefined ? undefined : inStock === 'true',
    });
  }

  @Get(':msId')
  async get(@Param('msId') msId: string) {
    const p = await this.products.getByMsId(msId);
    if (!p) throw new NotFoundException({ code: 'PRODUCT_NOT_FOUND', message: 'Товар не найден' });
    return p;
  }
}
