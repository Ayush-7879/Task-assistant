// Return `id` instead of `_id` / `__v` in API responses.
export const jsonOptions = {
  versionKey: false,
  transform: (_doc, ret) => {
    ret.id = ret._id;
    delete ret._id;
    return ret;
  },
};
