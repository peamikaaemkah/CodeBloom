class User {
  constructor({ id, username, fullName, role }) {
    this.id = id;
    this.username = username;
    this.fullName = fullName;
    this.role = role;
  }
  getProfile() {
    return { id: this.id, username: this.username, fullName: this.fullName, role: this.role };
  }
}
module.exports = User;