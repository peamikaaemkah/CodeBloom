const User = require("./User");

class Admin extends User {
  constructor(userData) {
    super(userData);
  }
  canManageSystem() {
    return this.role === "ADMIN";
  }
}
module.exports = Admin;